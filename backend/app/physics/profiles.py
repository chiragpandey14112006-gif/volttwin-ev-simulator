from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

VehiclePresetId = Literal["compact_suv_30", "compact_suv_45", "custom"]
BatteryChemistry = Literal["lfp", "nmc"]
BodyArchetype = Literal[
    "compact_suv",
    "coupe_suv",
    "hatchback",
    "fastback_sedan",
    "micro_ev",
    "pickup_utility",
]
FrontFasciaStyle = Literal[
    "split_drl_suv",
    "cyber_blade_coupe",
    "urban_c_bracket",
    "aero_splitter_sedan",
    "pixel_bar_city",
    "skid_grille_utility",
]
WheelSpokeStyle = Literal[
    "aero_turbine_5",
    "twin_blade_sport",
    "urban_spiral_4",
    "flush_aero_disc",
    "compact_steel_cap",
    "rugged_6spoke",
]
PaintFinishPreset = Literal[
    "cobalt_steel_metallic",
    "stealth_slate_metallic",
    "satin_graphite_matte",
    "obsidian_clearcoat",
    "arctic_titanium_pearl",
    "desert_bronze_metallic",
]
AeroPackage = Literal[
    "active_suv_cladding",
    "fastback_ducktail",
    "urban_hatch_spoiler",
    "active_diffuser_splitter",
    "city_flush_aero",
    "heavy_skid_utility",
]

CELSIUS_TO_KELVIN_OFFSET = 273.15


class VehicleVisualArchitecture(BaseModel):
    """Explicit 3D chassis proportions, body archetype, and exterior hardware packages."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    body_archetype: BodyArchetype = "compact_suv"
    wheelbase_mm: int = Field(default=2580, gt=2000, lt=3600)
    track_width_mm: int = Field(default=1540, gt=1200, lt=2000)
    ground_clearance_mm: int = Field(default=190, ge=130, le=260)
    roof_height_mm: int = Field(default=1616, gt=1250, lt=2200)
    front_fascia_style: FrontFasciaStyle = "split_drl_suv"
    wheel_spoke_style: WheelSpokeStyle = "aero_turbine_5"
    paint_finish_preset: PaintFinishPreset = "cobalt_steel_metallic"
    aero_package: AeroPackage = "active_suv_cladding"


class CustomVehicleOverrides(BaseModel):
    """User-overridable vehicle and environment parameters for custom profiles."""

    model_config = ConfigDict(extra="forbid")

    mass_kg: float | None = Field(default=None, ge=600.0, le=4500.0)
    drag_coefficient: float | None = Field(default=None, ge=0.15, le=0.65)
    frontal_area_m2: float | None = Field(default=None, ge=1.2, le=4.5)
    wheel_radius_m: float | None = Field(default=None, ge=0.20, le=0.55)
    drivetrain_mechanical_efficiency: float | None = Field(default=None, ge=0.80, le=0.995)
    auxiliary_load_w: float | None = Field(default=None, ge=0.0, le=10_000.0)
    pack_capacity_kwh: float | None = Field(default=None, ge=10.0, le=200.0)
    nominal_voltage_v: float | None = Field(default=None, ge=150.0, le=900.0)
    battery_chemistry: BatteryChemistry | None = None
    peak_power_kw: float | None = Field(default=None, ge=25.0, le=500.0)
    peak_torque_nm: float | None = Field(default=None, ge=80.0, le=1200.0)
    obc_power_kw: float | None = Field(default=None, ge=2.0, le=22.0)
    dc_charge_power_kw: float | None = Field(default=None, ge=15.0, le=350.0)
    ambient_temp_c: float | None = Field(default=None, ge=-20.0, le=55.0)
    initial_soc_pct: float | None = Field(default=None, ge=5.0, le=100.0)
    visual_architecture: VehicleVisualArchitecture | None = None


class VehicleProfile(BaseModel):
    """Physical vehicle and powertrain specification stored in SI units."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    id: VehiclePresetId
    label: str
    mass_kg: float = Field(ge=600.0, le=4500.0)
    drag_coefficient: float = Field(ge=0.15, le=0.65)
    frontal_area_m2: float = Field(ge=1.2, le=4.5)
    rolling_resistance_coeff: float = Field(default=0.0095, ge=0.004, le=0.03)
    wheel_radius_m: float = Field(default=0.345, ge=0.20, le=0.55)
    gear_ratio: float = Field(default=9.6, ge=2.0, le=20.0)
    drivetrain_mechanical_efficiency: float = Field(default=0.97, ge=0.80, le=0.995)
    pack_capacity_j: float = Field(gt=0.0)
    nominal_voltage_v: float = Field(ge=150.0, le=900.0)
    battery_chemistry: BatteryChemistry = "lfp"
    peak_power_w: float = Field(ge=25_000.0, le=500_000.0)
    peak_torque_nm: float = Field(ge=80.0, le=1200.0)
    obc_power_kw: float = Field(default=7.2, ge=2.0, le=22.0)
    dc_charge_power_kw: float = Field(default=60.0, ge=15.0, le=350.0)
    max_speed_mps: float = Field(default=140.0 / 3.6, ge=15.0, le=90.0)
    auxiliary_load_w: float = Field(default=650.0, ge=0.0, le=10_000.0)
    ambient_temp_k: float = Field(default=25.0 + CELSIUS_TO_KELVIN_OFFSET, ge=253.15, le=328.15)
    initial_soc: float = Field(default=0.85, ge=0.05, le=1.0)
    visual_architecture: VehicleVisualArchitecture = Field(default_factory=VehicleVisualArchitecture)

    @property
    def pack_capacity_kwh(self) -> float:
        return self.pack_capacity_j / 3_600_000.0

    @property
    def pack_charge_capacity_coulombs(self) -> float:
        return self.pack_capacity_j / self.nominal_voltage_v

    @property
    def ambient_temp_c(self) -> float:
        return self.ambient_temp_k - CELSIUS_TO_KELVIN_OFFSET


VEHICLE_PRESETS: dict[Literal["compact_suv_30", "compact_suv_45"], VehicleProfile] = {
    "compact_suv_30": VehicleProfile(
        id="compact_suv_30",
        label="Compact SUV 30.2 kWh LFP",
        mass_kg=1350.0,
        drag_coefficient=0.31,
        frontal_area_m2=2.38,
        pack_capacity_j=30.2 * 3_600_000.0,
        nominal_voltage_v=320.0,
        peak_power_w=95_000.0,
        peak_torque_nm=215.0,
        obc_power_kw=3.3,
        dc_charge_power_kw=50.0,
        visual_architecture=VehicleVisualArchitecture(
            body_archetype="hatchback",
            wheelbase_mm=2460,
            track_width_mm=1510,
            ground_clearance_mm=165,
            roof_height_mm=1515,
            front_fascia_style="urban_c_bracket",
            wheel_spoke_style="urban_spiral_4",
            paint_finish_preset="arctic_titanium_pearl",
            aero_package="urban_hatch_spoiler",
        ),
    ),
    "compact_suv_45": VehicleProfile(
        id="compact_suv_45",
        label="Compact SUV 45.0 kWh LFP",
        mass_kg=1480.0,
        drag_coefficient=0.31,
        frontal_area_m2=2.38,
        pack_capacity_j=45.0 * 3_600_000.0,
        nominal_voltage_v=355.0,
        peak_power_w=106_000.0,
        peak_torque_nm=215.0,
        obc_power_kw=7.2,
        dc_charge_power_kw=60.0,
        visual_architecture=VehicleVisualArchitecture(
            body_archetype="compact_suv",
            wheelbase_mm=2580,
            track_width_mm=1540,
            ground_clearance_mm=190,
            roof_height_mm=1616,
            front_fascia_style="split_drl_suv",
            wheel_spoke_style="aero_turbine_5",
            paint_finish_preset="cobalt_steel_metallic",
            aero_package="active_suv_cladding",
        ),
    ),
}


def build_vehicle_profile(
    preset_id: VehiclePresetId = "compact_suv_45",
    overrides: CustomVehicleOverrides | None = None,
) -> VehicleProfile:
    """Construct an immutable SI VehicleProfile from a preset and optional overrides."""
    base_key: Literal["compact_suv_30", "compact_suv_45"] = (
        "compact_suv_30" if preset_id == "compact_suv_30" else "compact_suv_45"
    )
    base = VEHICLE_PRESETS[base_key]
    updates: dict[str, object] = {"id": preset_id}

    if preset_id == "custom":
        updates["label"] = "Custom EV Profile"

    if overrides is not None:
        if preset_id == "custom":
            if overrides.mass_kg is not None:
                updates["mass_kg"] = overrides.mass_kg
            if overrides.drag_coefficient is not None:
                updates["drag_coefficient"] = overrides.drag_coefficient
            if overrides.frontal_area_m2 is not None:
                updates["frontal_area_m2"] = overrides.frontal_area_m2
            if overrides.wheel_radius_m is not None:
                updates["wheel_radius_m"] = overrides.wheel_radius_m
            if overrides.drivetrain_mechanical_efficiency is not None:
                updates["drivetrain_mechanical_efficiency"] = overrides.drivetrain_mechanical_efficiency
            if overrides.auxiliary_load_w is not None:
                updates["auxiliary_load_w"] = overrides.auxiliary_load_w
            if overrides.pack_capacity_kwh is not None:
                updates["pack_capacity_j"] = overrides.pack_capacity_kwh * 3_600_000.0
            if overrides.nominal_voltage_v is not None:
                updates["nominal_voltage_v"] = overrides.nominal_voltage_v
            if overrides.battery_chemistry is not None:
                updates["battery_chemistry"] = overrides.battery_chemistry
            if overrides.peak_power_kw is not None:
                updates["peak_power_w"] = overrides.peak_power_kw * 1000.0
            if overrides.peak_torque_nm is not None:
                updates["peak_torque_nm"] = overrides.peak_torque_nm
            if overrides.obc_power_kw is not None:
                updates["obc_power_kw"] = overrides.obc_power_kw
            if overrides.dc_charge_power_kw is not None:
                updates["dc_charge_power_kw"] = overrides.dc_charge_power_kw
            if overrides.visual_architecture is not None:
                updates["visual_architecture"] = overrides.visual_architecture
        if overrides.ambient_temp_c is not None:
            updates["ambient_temp_k"] = overrides.ambient_temp_c + CELSIUS_TO_KELVIN_OFFSET
        if overrides.initial_soc_pct is not None:
            updates["initial_soc"] = overrides.initial_soc_pct / 100.0

    return base.model_copy(update=updates)
