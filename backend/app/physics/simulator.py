from collections.abc import Callable
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.physics.battery import BatteryPack, BatteryStepResult, FaultFlags, NUM_MODULES
from app.physics.charging import (
    CHARGER_PROFILES,
    ChargerId,
    ChargingConfig,
    ChargingSessionController,
    compute_effective_tariff,
)
from app.physics.drivetrain import DrivetrainStepResult, RegenLevel, step_drivetrain
from app.physics.environment import (
    ENVIRONMENT_PRESETS,
    EnvironmentConfig,
    EnvironmentPresetId,
    HvacMode,
    ROAD_SURFACES,
    RoadSurfaceId,
    SURFACE_ALIASES,
    compute_effective_friction_mu,
    compute_effective_wind_mps,
    compute_moist_air_density,
)
from app.physics.parts_health import PartId, PartsHealthManager
from app.physics.profiles import (
    CELSIUS_TO_KELVIN_OFFSET,
    CustomVehicleOverrides,
    VehiclePresetId,
    VehicleProfile,
    build_vehicle_profile,
)
from app.physics.routes import RouteId, sample_route

FIXED_DT_S = 0.05
BASELINE_CONSUMPTION_WH_PER_KM = 140.0
ALLOWED_SPEED_MULTIPLIERS: frozenset[float] = frozenset({0.5, 1.0, 2.0, 5.0})


def _validate_speed_multiplier(value: float) -> float:
    mult = float(value)
    if mult not in ALLOWED_SPEED_MULTIPLIERS:
        raise ValueError("speed_multiplier must be one of 0.5, 1.0, 2.0, 5.0")
    return mult


DriveMode = Literal["route", "manual", "charging"]
SpeedMultiplier = Annotated[float, AfterValidator(_validate_speed_multiplier)]


class ManualInputs(BaseModel):
    """Driver pedal and regenerative braking commands for live manual control."""

    model_config = ConfigDict(extra="forbid")

    throttle: float = Field(default=0.0, ge=0.0, le=1.0)
    brake: float = Field(default=0.0, ge=0.0, le=1.0)
    regen_level: RegenLevel = 2
    grade_pct: float | None = Field(default=None, ge=-45.0, le=45.0)


class SimulationConfig(BaseModel):
    """Configuration payload for initializing or reconfiguring the HIL simulator."""

    model_config = ConfigDict(extra="forbid")

    profile_id: VehiclePresetId = "compact_suv_45"
    custom_overrides: CustomVehicleOverrides | None = None
    route_id: RouteId = "urban_stop_go"
    mode: DriveMode = "route"
    speed_multiplier: SpeedMultiplier = 1.0
    regen_level: RegenLevel = 2
    faults: FaultFlags = Field(default_factory=FaultFlags)
    environment: EnvironmentConfig = Field(default_factory=EnvironmentConfig)
    charging: ChargingConfig = Field(default_factory=ChargingConfig)
    part_specs: dict[PartId, str] = Field(default_factory=dict)
    design_part_specs: dict[str, str] = Field(default_factory=dict)
    part_faults: dict[PartId, bool] = Field(default_factory=dict)
    extra_powertrain_eff_delta: float = Field(default=0.0, ge=-0.15, le=0.15)
    apply_legacy_mass_deltas: bool = True
    design_cooling_mult: float = Field(default=1.0, ge=0.4, le=2.0)


class EVSimulator:
    """Deterministic 20 Hz fixed-timestep EV longitudinal dynamics and electro-thermal simulator."""

    def __init__(
        self,
        config: SimulationConfig | None = None,
        risk_predictor: Callable[[dict[str, object]], float] | None = None,
        step_observer: Callable[["EVSimulator", dict[str, object]], None] | None = None,
        ml_predictor: Callable[["EVSimulator", dict[str, object]], tuple[float, float]] | None = None,
        on_reset: Callable[[], None] | None = None,
        session_id: str = "rest",
        numeric_observer: Callable[["EVSimulator"], None] | None = None,
    ) -> None:
        self._risk_predictor = risk_predictor
        self._step_observer = step_observer
        self._numeric_observer = numeric_observer
        self._ml_predictor = ml_predictor
        self._on_reset = on_reset
        self.session_id: str = session_id
        self._init_state(config)

    def _init_state(self, config: SimulationConfig | None = None) -> None:
        cfg = config or SimulationConfig()
        overrides = cfg.custom_overrides
        if "environment" in cfg.model_fields_set:
            overrides = (overrides or CustomVehicleOverrides()).model_copy(
                update={"ambient_temp_c": cfg.environment.ambient_temp_c}
            )
        elif (
            (overrides is None or overrides.ambient_temp_c is None)
            and cfg.environment.ambient_temp_c != 25.0
        ):
            overrides = (overrides or CustomVehicleOverrides()).model_copy(
                update={"ambient_temp_c": cfg.environment.ambient_temp_c}
            )
        self.profile: VehicleProfile = build_vehicle_profile(cfg.profile_id, overrides)
        self._visual_architecture_payload: dict[str, object] = (
            self.profile.visual_architecture.model_dump(mode="json")
        )
        self.environment: EnvironmentConfig = cfg.environment.model_copy(
            update={"ambient_temp_c": round(self.profile.ambient_temp_c, 2)}
        )
        self.route_id: RouteId = cfg.route_id
        self.mode: DriveMode = cfg.mode
        self.speed_multiplier: float = _validate_speed_multiplier(cfg.speed_multiplier)
        self.manual_inputs = ManualInputs(regen_level=cfg.regen_level)
        self._extra_powertrain_eff_delta: float = cfg.extra_powertrain_eff_delta
        self._apply_legacy_mass_deltas: bool = cfg.apply_legacy_mass_deltas
        self._design_cooling_mult: float = cfg.design_cooling_mult
        self.battery = BatteryPack(self.profile)
        self.battery.faults = cfg.faults.model_copy()
        self.charging = ChargingSessionController(ambient_temp_c=self.environment.ambient_temp_c)
        self.charging.config = cfg.charging.model_copy()

        self.parts_health = PartsHealthManager(ambient_temp_c=self.environment.ambient_temp_c)
        self.parts_health.set_design_part_specs(cfg.design_part_specs)
        for pid, spec_id in cfg.part_specs.items():
            self.parts_health.swap_spec(pid, spec_id)
        for pid, enabled in cfg.part_faults.items():
            self.parts_health.set_part_fault(pid, enabled)
        self.parts_health.set_part_fault("battery_pack", self.battery.faults.hot_cell_mod04)
        self.parts_health.set_part_fault("cooling_loop", self.battery.faults.coolant_pump_failure)

        mods = self.parts_health.get_modifiers(
            self.environment, apply_mass_deltas=self._apply_legacy_mass_deltas
        )
        effective_chemistry = (
            self.profile.battery_chemistry
            if (cfg.profile_id == "custom" and overrides is not None and overrides.battery_chemistry is not None)
            else mods.battery_chemistry
        )
        self.battery.set_spec_modifiers(
            mods.cooling_mult * self._design_cooling_mult,
            mods.pack_esr_mult,
            active_chiller=mods.has_active_chiller,
            chemistry=effective_chemistry,
        )

        self.elapsed_s: float = 0.0
        self.speed_mps: float = 0.0
        self.distance_m: float = 0.0
        self.grade_pct: float = 0.0
        self.energy_consumed_wh: float = 0.0
        self.energy_regen_wh: float = 0.0
        self._driver_integral_err: float = 0.0
        self._time_accumulator_s: float = 0.0
        self._last_drivetrain = DrivetrainStepResult(
            next_speed_mps=0.0,
            distance_delta_m=0.0,
            motor_torque_nm=0.0,
            motor_rpm=0.0,
            motor_power_w=0.0,
            regen_power_w=0.0,
            pack_power_demand_w=self.profile.auxiliary_load_w + mods.hvac_power_w,
            f_drag_n=0.0,
            f_roll_n=0.0,
            f_grade_n=0.0,
            f_friction_brake_n=0.0,
        )
        self._last_battery: BatteryStepResult = self.battery.snapshot()
        self.charging.step(
            dt_s=0.0,
            active=False,
            soc=self.battery.soc,
            pack_voltage_v=self.battery.pack_voltage_v,
            profile=self.profile,
            ambient_temp_c=self.environment.ambient_temp_c,
            solar_load_wm2=self.environment.solar_load_wm2,
            obc_eff=self.parts_health._eff_pct["obc_charger"] / 100.0,
            min_mod_temp_c=self.battery.min_temp_c,
            max_mod_temp_c=self.battery.max_temp_c,
            obc_temp_c=self.parts_health._temps_c["obc_charger"],
        )

    def reset(self, config: SimulationConfig | None = None) -> None:
        """Reset all vehicle, battery, part health, and route state deterministically."""
        if self._on_reset is not None:
            self._on_reset()
        self._init_state(config)

    def set_mode(self, mode: DriveMode) -> None:
        self.mode = mode
        self._driver_integral_err = 0.0
        if mode == "charging":
            self.speed_mps = 0.0
            self.grade_pct = 0.0

    def set_charging_config(
        self,
        *,
        charger_id: ChargerId | None = None,
        target_soc_pct: float | None = None,
        solar_hours_discount: bool | None = None,
        home_tariff_inr_kwh: float | None = None,
        public_dc_tariff_inr_kwh: float | None = None,
        reset_session: bool = False,
        soc_pct: float | None = None,
    ) -> None:
        if reset_session:
            self.charging.reset(ambient_temp_c=self.environment.ambient_temp_c)
        self.charging.update_config(
            charger_id=charger_id,
            target_soc_pct=target_soc_pct,
            solar_hours_discount=solar_hours_discount,
            home_tariff_inr_kwh=home_tariff_inr_kwh,
            public_dc_tariff_inr_kwh=public_dc_tariff_inr_kwh,
        )
        if soc_pct is not None:
            self.battery.soc = min(max(soc_pct / 100.0, 0.02), 1.0)
            self.battery._refresh_idle_terminal_state()
            self._last_battery = self.battery.snapshot()
        self.charging.step(
            dt_s=0.0,
            active=(self.mode == "charging"),
            soc=self.battery.soc,
            pack_voltage_v=self.battery.pack_voltage_v,
            profile=self.profile,
            ambient_temp_c=self.environment.ambient_temp_c,
            solar_load_wm2=self.environment.solar_load_wm2,
            obc_eff=self.parts_health._eff_pct["obc_charger"] / 100.0,
            min_mod_temp_c=self.battery.min_temp_c,
            max_mod_temp_c=self.battery.max_temp_c,
            obc_temp_c=self.parts_health._temps_c["obc_charger"],
        )

    def set_route(self, route_id: RouteId) -> None:
        self.route_id = route_id
        self.distance_m = 0.0
        self.energy_consumed_wh = 0.0
        self.energy_regen_wh = 0.0
        self._driver_integral_err = 0.0

    def set_manual_inputs(
        self,
        throttle: float | None = None,
        brake: float | None = None,
        regen_level: RegenLevel | None = None,
        grade_pct: float | None = None,
    ) -> None:
        if throttle is not None:
            self.manual_inputs.throttle = min(max(throttle, 0.0), 1.0)
        if brake is not None:
            self.manual_inputs.brake = min(max(brake, 0.0), 1.0)
        if regen_level is not None:
            self.manual_inputs.regen_level = regen_level
        if grade_pct is not None:
            self.manual_inputs.grade_pct = min(max(grade_pct, -45.0), 45.0)

    def set_faults(self, faults: FaultFlags) -> None:
        self.battery.faults = faults.model_copy()
        self.parts_health.set_part_fault("battery_pack", self.battery.faults.hot_cell_mod04)
        self.parts_health.set_part_fault("cooling_loop", self.battery.faults.coolant_pump_failure)

    def set_part_fault(self, part_id: PartId, enabled: bool) -> None:
        self.parts_health.set_part_fault(part_id, enabled)
        if part_id == "battery_pack":
            self.battery.faults.hot_cell_mod04 = enabled
        elif part_id == "cooling_loop":
            self.battery.faults.coolant_pump_failure = enabled

    def repair_part(self, part_id: PartId) -> None:
        self.parts_health.repair_part(part_id, self.environment.ambient_temp_c)
        if part_id == "battery_pack":
            self.battery.faults.hot_cell_mod04 = False
            self.battery.faults.aggressive_thermal_load = False
            self.battery.temps_k.fill(self.profile.ambient_temp_k)
        elif part_id == "cooling_loop":
            self.battery.faults.coolant_pump_failure = False

    def repair_all_parts(self) -> None:
        self.battery.faults = FaultFlags()
        self.battery.temps_k.fill(self.profile.ambient_temp_k)
        self.parts_health.repair_all(self.environment.ambient_temp_c)

    def set_speed_multiplier(self, multiplier: float) -> None:
        self.speed_multiplier = _validate_speed_multiplier(multiplier)

    def set_ambient_temp_c(self, ambient_temp_c: float) -> None:
        clamped_c = min(max(ambient_temp_c, -20.0), 55.0)
        self.profile = self.profile.model_copy(
            update={"ambient_temp_k": clamped_c + CELSIUS_TO_KELVIN_OFFSET}
        )
        self.environment = self.environment.model_copy(update={"ambient_temp_c": clamped_c})
        self.battery.set_profile(self.profile)
        if self.elapsed_s == 0.0:
            self.battery.temps_k.fill(self.profile.ambient_temp_k)
            self.parts_health.repair_all(clamped_c)

    def set_environment(
        self,
        *,
        ambient_temp_c: float | None = None,
        humidity_pct: float | None = None,
        wind_speed_kmh: float | None = None,
        wind_heading_deg: float | None = None,
        road_surface: RoadSurfaceId | str | None = None,
        precipitation_mmh: float | None = None,
        altitude_m: float | None = None,
        hvac_setpoint_c: float | None = None,
        solar_load_wm2: float | None = None,
        hvac_mode: HvacMode | None = None,
    ) -> None:
        updates: dict[str, object] = {}
        if ambient_temp_c is not None:
            clamped_c = min(max(ambient_temp_c, -20.0), 55.0)
            self.set_ambient_temp_c(clamped_c)
            updates["ambient_temp_c"] = clamped_c
        if humidity_pct is not None:
            updates["humidity_pct"] = min(max(humidity_pct, 5.0), 100.0)
        if wind_speed_kmh is not None:
            updates["wind_speed_kmh"] = min(max(wind_speed_kmh, -60.0), 90.0)
        if wind_heading_deg is not None:
            updates["wind_heading_deg"] = min(max(wind_heading_deg, 0.0), 360.0)
        if road_surface is not None:
            resolved_surf = SURFACE_ALIASES.get(road_surface)
            if resolved_surf is not None:
                updates["road_surface"] = resolved_surf
        if precipitation_mmh is not None:
            updates["precipitation_mmh"] = min(max(precipitation_mmh, 0.0), 150.0)
        if altitude_m is not None:
            updates["altitude_m"] = min(max(altitude_m, 0.0), 5000.0)
        if hvac_setpoint_c is not None:
            updates["hvac_setpoint_c"] = min(max(hvac_setpoint_c, 16.0), 28.0)
        if solar_load_wm2 is not None:
            updates["solar_load_wm2"] = min(max(solar_load_wm2, 0.0), 1200.0)
        if hvac_mode is not None:
            updates["hvac_mode"] = hvac_mode
        if updates:
            self.environment = self.environment.model_copy(update=updates)

    def apply_env_preset(self, preset_id: EnvironmentPresetId) -> None:
        preset = ENVIRONMENT_PRESETS[preset_id]
        cfg = preset.config
        self.set_environment(
            ambient_temp_c=cfg.ambient_temp_c,
            humidity_pct=cfg.humidity_pct,
            wind_speed_kmh=cfg.wind_speed_kmh,
            wind_heading_deg=cfg.wind_heading_deg,
            road_surface=cfg.road_surface,
            precipitation_mmh=cfg.precipitation_mmh,
            altitude_m=cfg.altitude_m,
            hvac_setpoint_c=cfg.hvac_setpoint_c,
            solar_load_wm2=cfg.solar_load_wm2,
            hvac_mode=cfg.hvac_mode,
        )

    def swap_part_spec(self, part_id: PartId, spec_id: str) -> bool:
        changed = self.parts_health.swap_spec(part_id, spec_id)
        if changed:
            mods = self.parts_health.get_modifiers(
                self.environment, apply_mass_deltas=self._apply_legacy_mass_deltas
            )
            self.battery.set_spec_modifiers(
                mods.cooling_mult * self._design_cooling_mult,
                mods.pack_esr_mult,
                active_chiller=mods.has_active_chiller,
                chemistry=mods.battery_chemistry,
            )
        return changed

    def _compute_route_pedals(self, target_speed_mps: float) -> tuple[float, float]:
        err = target_speed_mps - self.speed_mps
        if target_speed_mps <= 0.05 and self.speed_mps <= 0.4:
            self._driver_integral_err = 0.0
            return 0.0, 0.6

        if (err < -0.25 and self._driver_integral_err > 0.0) or (
            err > 0.25 and self._driver_integral_err < 0.0
        ):
            self._driver_integral_err *= 0.5

        self._driver_integral_err = min(max(self._driver_integral_err + err * FIXED_DT_S, -6.0), 6.0)
        command = 0.35 * err + 0.08 * self._driver_integral_err
        if command >= 0.0:
            return min(command, 1.0), 0.0
        return 0.0, min(-command, 1.0)

    def step(self, num_steps: int = 1, *, serialize: bool = True) -> dict[str, object]:
        """Advance simulation by an integer count of fixed 0.05s steps and return telemetry dict."""
        if num_steps < 0:
            raise ValueError("num_steps must be non-negative")
        if num_steps == 0:
            return self.to_telemetry_dict() if serialize else {}

        last_raw_payload: dict[str, object] | None = None
        for step_idx in range(num_steps):
            air_density = compute_moist_air_density(
                self.environment.altitude_m,
                self.environment.ambient_temp_c,
                self.environment.humidity_pct,
            )
            wind_mps = compute_effective_wind_mps(
                self.environment.wind_speed_kmh, self.environment.wind_heading_deg
            )
            mods = self.parts_health.get_modifiers(
                self.environment,
                apply_mass_deltas=self._apply_legacy_mass_deltas,
                air_density_kg_m3=air_density,
            )
            road_spec = ROAD_SURFACES[self.environment.road_surface]
            effective_mu = compute_effective_friction_mu(
                self.environment.road_surface,
                self.environment.precipitation_mmh,
                mods.grip_mult,
            )
            self.battery.set_spec_modifiers(
                mods.cooling_mult * self._design_cooling_mult,
                mods.pack_esr_mult,
                active_chiller=mods.has_active_chiller,
            )

            obc_eff = self.parts_health._eff_pct["obc_charger"] / 100.0
            obc_temp_c = self.parts_health._temps_c["obc_charger"]

            if self.mode == "charging":
                self.speed_mps = 0.0
                self.grade_pct = 0.0
                charge_res = self.charging.step(
                    dt_s=FIXED_DT_S,
                    active=True,
                    soc=self.battery.soc,
                    pack_voltage_v=self.battery.pack_voltage_v,
                    profile=self.profile,
                    ambient_temp_c=self.environment.ambient_temp_c,
                    solar_load_wm2=self.environment.solar_load_wm2,
                    obc_eff=obc_eff,
                    min_mod_temp_c=self.battery.min_temp_c,
                    max_mod_temp_c=self.battery.max_temp_c,
                    obc_temp_c=obc_temp_c,
                )
                net_pack_demand_w = (self.profile.auxiliary_load_w + mods.hvac_power_w) - charge_res.power_to_pack_w
                drive = DrivetrainStepResult(
                    next_speed_mps=0.0,
                    distance_delta_m=0.0,
                    motor_torque_nm=0.0,
                    motor_rpm=0.0,
                    motor_power_w=0.0,
                    regen_power_w=0.0,
                    pack_power_demand_w=net_pack_demand_w,
                    f_drag_n=0.0,
                    f_roll_n=0.0,
                    f_grade_n=0.0,
                    f_friction_brake_n=0.0,
                )
            else:
                sample = sample_route(self.route_id, self.elapsed_s, self.distance_m)
                if self.mode == "route":
                    self.grade_pct = sample.grade_pct
                    throttle, brake = self._compute_route_pedals(sample.target_speed_mps)
                    regen_level = self.manual_inputs.regen_level
                    coasting_regen = False
                else:
                    self.grade_pct = (
                        self.manual_inputs.grade_pct
                        if self.manual_inputs.grade_pct is not None
                        else sample.grade_pct
                    )
                    throttle = self.manual_inputs.throttle
                    brake = self.manual_inputs.brake
                    regen_level = self.manual_inputs.regen_level
                    coasting_regen = True

                drive = step_drivetrain(
                    profile=self.profile,
                    speed_mps=self.speed_mps,
                    grade_pct=self.grade_pct,
                    throttle=throttle,
                    brake=brake,
                    regen_level=regen_level,
                    soc=self.battery.soc,
                    min_mod_temp_c=self.battery.min_temp_c,
                    max_mod_temp_c=self.battery.max_temp_c,
                    dt_s=FIXED_DT_S,
                    coasting_regen=coasting_regen,
                    air_density_kg_m3=air_density,
                    wind_speed_mps=wind_mps,
                    rolling_resistance_mult=road_spec.rolling_mult * mods.crr_mult,
                    road_friction_mu=effective_mu,
                    motor_eff_delta=mods.motor_eff_delta + self._extra_powertrain_eff_delta,
                    inverter_eff_delta=mods.inverter_eff_delta,
                    extra_aux_load_w=mods.hvac_power_w,
                    mass_delta_kg=mods.mass_delta_kg,
                    extra_drag_force_n=mods.extra_drag_force_n,
                )
                charge_res = self.charging.step(
                    dt_s=FIXED_DT_S,
                    active=False,
                    soc=self.battery.soc,
                    pack_voltage_v=self.battery.pack_voltage_v,
                    profile=self.profile,
                    ambient_temp_c=self.environment.ambient_temp_c,
                    solar_load_wm2=self.environment.solar_load_wm2,
                    obc_eff=obc_eff,
                    min_mod_temp_c=self.battery.min_temp_c,
                    max_mod_temp_c=self.battery.max_temp_c,
                    obc_temp_c=obc_temp_c,
                )

            self.battery.advance_state(drive.pack_power_demand_w, FIXED_DT_S)
            charger_spec = CHARGER_PROFILES[self.charging.config.charger_id]
            self.parts_health.step(
                dt_s=FIXED_DT_S,
                env=self.environment,
                battery=self.battery,
                drive=drive,
                speed_mps=drive.next_speed_mps,
                faults=self.battery.faults,
                pack_capacity_kwh=self.profile.pack_capacity_kwh,
                nominal_voltage_v=self.profile.nominal_voltage_v,
                air_density_kg_m3=air_density,
                wind_speed_mps=wind_mps,
                hvac_power_w=mods.hvac_power_w,
                effective_mu=effective_mu,
                charging_grid_kw=charge_res.grid_power_kw,
                charging_supply_type=charger_spec.supply_type,
                ccs2_pin_temp_c=charge_res.ccs2_pin_temp_c,
            )

            self.speed_mps = drive.next_speed_mps
            self.distance_m += drive.distance_delta_m
            self.elapsed_s += FIXED_DT_S

            p_pack_w = self.battery.pack_voltage_v * self.battery.pack_current_a
            if p_pack_w >= 0.0:
                self.energy_consumed_wh += (p_pack_w * FIXED_DT_S) / 3600.0
            else:
                self.energy_regen_wh += (-p_pack_w * FIXED_DT_S) / 3600.0

            self._last_drivetrain = drive
            if self._numeric_observer is not None:
                self._numeric_observer(self)

            is_final = step_idx == num_steps - 1
            if is_final:
                if serialize or self._step_observer is not None:
                    self._last_battery = self.battery.snapshot()
                    last_raw_payload = self._serialize_raw_telemetry(
                        air_density=air_density,
                        effective_mu=effective_mu,
                        hvac_power_w=mods.hvac_power_w,
                        battery_snapshot=self._last_battery,
                    )
                    if self._step_observer is not None:
                        self._step_observer(self, last_raw_payload)
            elif self._step_observer is not None:
                self._last_battery = self.battery.snapshot()
                raw_payload = self._serialize_raw_telemetry(
                    air_density=air_density,
                    effective_mu=effective_mu,
                    hvac_power_w=mods.hvac_power_w,
                    battery_snapshot=self._last_battery,
                )
                self._step_observer(self, raw_payload)

        if not serialize:
            return {}
        return self.to_telemetry_dict(last_raw_payload)

    def advance_wall_time(self, wall_dt_s: float) -> dict[str, object]:
        """Advance fixed 0.05s simulation steps proportional to wall_dt_s * speed_multiplier."""
        self._time_accumulator_s += max(wall_dt_s, 0.0) * self.speed_multiplier
        steps = int((self._time_accumulator_s + 1e-9) // FIXED_DT_S)
        if steps > 0:
            self._time_accumulator_s = max(0.0, self._time_accumulator_s - steps * FIXED_DT_S)
            return self.step(steps)
        return self.to_telemetry_dict()

    def _estimate_remaining_range_km(self) -> float:
        remaining_wh = self.battery.soc * self.profile.pack_capacity_kwh * 1000.0
        distance_km = self.distance_m / 1000.0
        if distance_km >= 0.5:
            net_wh = max(self.energy_consumed_wh - self.energy_regen_wh, 1.0)
            observed_wh_per_km = net_wh / distance_km
            blended_wh_per_km = 0.65 * observed_wh_per_km + 0.35 * BASELINE_CONSUMPTION_WH_PER_KM
        else:
            blended_wh_per_km = BASELINE_CONSUMPTION_WH_PER_KM
        effective_wh_per_km = min(max(blended_wh_per_km, 75.0), 450.0)
        return remaining_wh / effective_wh_per_km

    def _collect_active_faults(self) -> list[str]:
        faults: list[str] = []
        if self.battery.faults.coolant_pump_failure:
            faults.append("coolant_pump_failure")
        if self.battery.faults.hot_cell_mod04:
            faults.append("hot_cell_mod04")
        if self.battery.faults.aggressive_thermal_load:
            faults.append("aggressive_thermal_load")
        for pid, active in self.parts_health.get_part_faults().items():
            if active and pid not in ("battery_pack", "cooling_loop"):
                faults.append(f"{pid}_fault")
        max_temp = self.battery.max_temp_c
        if max_temp >= 55.0:
            faults.append("thermal_critical")
        elif max_temp >= 45.0:
            faults.append("thermal_warning")
        return faults

    def _serialize_environment(
        self,
        *,
        air_density: float | None = None,
        effective_mu: float | None = None,
        hvac_power_w: float | None = None,
    ) -> dict[str, object]:
        if air_density is None or effective_mu is None or hvac_power_w is None:
            resolved_rho = (
                air_density
                if air_density is not None
                else compute_moist_air_density(
                    self.environment.altitude_m,
                    self.environment.ambient_temp_c,
                    self.environment.humidity_pct,
                )
            )
            mods = self.parts_health.get_modifiers(
                self.environment,
                apply_mass_deltas=self._apply_legacy_mass_deltas,
                air_density_kg_m3=resolved_rho,
            )
            resolved_mu = (
                effective_mu
                if effective_mu is not None
                else compute_effective_friction_mu(
                    self.environment.road_surface,
                    self.environment.precipitation_mmh,
                    mods.grip_mult,
                )
            )
            resolved_hvac_w = hvac_power_w if hvac_power_w is not None else mods.hvac_power_w
        else:
            resolved_rho = air_density
            resolved_mu = effective_mu
            resolved_hvac_w = hvac_power_w

        return {
            "ambient_temp_c": round(self.environment.ambient_temp_c, 1),
            "humidity_pct": round(self.environment.humidity_pct, 1),
            "wind_speed_kmh": 0.0 + round(self.environment.wind_speed_kmh, 1),
            "wind_heading_deg": round(self.environment.wind_heading_deg, 1),
            "road_surface": self.environment.road_surface,
            "friction_mu": round(resolved_mu, 2),
            "precipitation_mmh": round(self.environment.precipitation_mmh, 1),
            "altitude_m": round(self.environment.altitude_m, 1),
            "air_density_kgm3": round(resolved_rho, 3),
            "hvac_setpoint_c": round(self.environment.hvac_setpoint_c, 1),
            "solar_load_wm2": round(self.environment.solar_load_wm2, 1),
            "hvac_mode": self.environment.hvac_mode,
            "hvac_power_kw": round(resolved_hvac_w / 1000.0, 2),
        }

    def _serialize_charging(self) -> dict[str, object]:
        cfg = self.charging.config
        spec = CHARGER_PROFILES[cfg.charger_id]
        base_tariff, gst_pct, eff_tariff = compute_effective_tariff(cfg)
        obc_eff = self.parts_health._eff_pct.get("obc_charger", 92.0) / 100.0
        obc_temp_c = self.parts_health._temps_c.get("obc_charger", self.environment.ambient_temp_c)
        eta_80, eta_100 = self.charging.ensure_etas(
            soc=self.battery.soc,
            profile=self.profile,
            obc_eff=obc_eff,
            min_mod_temp_c=self.battery.min_temp_c,
            max_mod_temp_c=self.battery.max_temp_c,
            obc_temp_c=obc_temp_c,
        )
        vehicle_limit = (
            self.profile.obc_power_kw
            if spec.supply_type == "AC"
            else min(self.profile.dc_charge_power_kw, self.profile.pack_capacity_kwh * (1.65 if self.profile.battery_chemistry == "nmc" else 1.40))
        )
        return {
            "is_charging": self.mode == "charging",
            "charger_id": cfg.charger_id,
            "charger_label": spec.label,
            "supply_type": spec.supply_type,
            "charger_max_kw": round(spec.max_power_kw, 1),
            "vehicle_limit_kw": round(vehicle_limit, 1),
            "grid_power_kw": round(self.charging.last_grid_kw, 2),
            "pack_charge_power_kw": round(self.charging.last_pack_kw, 2),
            "target_soc_pct": round(cfg.target_soc_pct, 1),
            "eta_80_min": round(eta_80, 1),
            "eta_100_min": round(eta_100, 1),
            "ccs2_pin_temp_c": round(self.charging.ccs2_pin_temp_c, 1),
            "thermal_throttling": self.charging.last_throttling,
            "throttle_reason": self.charging.last_throttle_reason,
            "energy_delivered_kwh": round(self.charging.energy_delivered_kwh, 3),
            "session_cost_inr": round(self.charging.session_cost_inr, 2),
            "base_tariff_inr_kwh": base_tariff,
            "gst_pct": gst_pct,
            "effective_tariff_inr_kwh": eff_tariff,
            "solar_hours_discount": cfg.solar_hours_discount,
            "elapsed_charge_s": round(self.charging.elapsed_charge_s, 1),
        }

    def _serialize_raw_telemetry(
        self,
        *,
        air_density: float | None = None,
        effective_mu: float | None = None,
        hvac_power_w: float | None = None,
        battery_snapshot: BatteryStepResult | None = None,
    ) -> dict[str, object]:
        """Serialize current internal SI state into the shared 20 Hz telemetry schema without ML hooks."""
        batt = battery_snapshot if battery_snapshot is not None else self.battery.snapshot()
        drive = self._last_drivetrain
        max_t = self.battery.max_temp_c

        return {
            "session_id": self.session_id,
            "timestamp": round(self.elapsed_s, 4),
            "speed_kmh": 0.0 + round(max(0.0, self.speed_mps * 3.6), 2),
            "grade_pct": 0.0 + round(max(-45.0, min(45.0, self.grade_pct)), 2),
            "motor_power_kw": 0.0 + round(drive.motor_power_w / 1000.0, 3),
            "regen_power_kw": 0.0 + round(max(0.0, drive.regen_power_w / 1000.0), 3),
            "torque_nm": 0.0 + round(drive.motor_torque_nm, 2),
            "motor_rpm": 0.0 + round(drive.motor_rpm, 1),
            "pack_voltage_v": 0.0 + round(max(0.0, batt.pack_voltage_v), 2),
            "pack_current_a": 0.0 + round(batt.pack_current_a, 2),
            "soc_pct": 0.0 + round(min(max(batt.soc * 100.0, 0.0), 100.0), 2),
            "remaining_range_km": 0.0 + round(max(0.0, self._estimate_remaining_range_km()), 2),
            "thermal_risk_score": 0.0,
            "active_faults": self._collect_active_faults(),
            "modules": [
                {
                    "id": idx,
                    "temp_c": 0.0 + round(batt.module_temps_c[idx], 2),
                    "voltage_v": 0.0 + round(max(0.0, batt.module_voltages_v[idx]), 3),
                    "resistance_mohm": 0.0 + round(max(0.0, batt.module_resistances_mohm[idx]), 3),
                }
                for idx in range(NUM_MODULES)
            ],
            "environment": self._serialize_environment(
                air_density=air_density,
                effective_mu=effective_mu,
                hvac_power_w=hvac_power_w,
            ),
            "parts": self.parts_health.serialize_parts(max_t),
            "all_parts": self.parts_health.serialize_all_parts(max_t),
            "vehicle_health_score": self.parts_health.compute_vehicle_health_score(),
            "active_dtc_alerts": self.parts_health.collect_active_dtc_alerts(
                self.battery.faults, max_t
            ),
            "charging": self._serialize_charging(),
            "visual_architecture": self._visual_architecture_payload,
        }

    def to_telemetry_dict(self, precomputed_raw: dict[str, object] | None = None) -> dict[str, object]:
        """Serialize current internal SI state into the shared 20 Hz telemetry schema."""
        payload = precomputed_raw if precomputed_raw is not None else self._serialize_raw_telemetry()
        if self._ml_predictor is not None:
            risk_score, pred_range_km = self._ml_predictor(self, payload)
            payload["thermal_risk_score"] = 0.0 + round(min(max(float(risk_score), 0.0), 1.0), 4)
            payload["remaining_range_km"] = 0.0 + round(max(float(pred_range_km), 0.0), 2)
        elif self._risk_predictor is not None:
            score = self._risk_predictor(payload)
            payload["thermal_risk_score"] = 0.0 + round(min(max(float(score), 0.0), 1.0), 4)
        return payload
