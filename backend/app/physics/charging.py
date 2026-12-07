from dataclasses import dataclass
import math
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.physics.profiles import BatteryChemistry, VehicleProfile

ChargerId = Literal[
    "ac_home_3_3kw",
    "ac_wallbox_7_2kw",
    "dc_highway_60kw",
    "dc_ultrafast_120kw",
]
SupplyType = Literal["AC", "DC"]

DEFAULT_HOME_TARIFF_INR_KWH = 7.0
DEFAULT_PUBLIC_DC_TARIFF_INR_KWH = 19.0
PUBLIC_DC_GST_PCT = 18.0
SOLAR_HOURS_DISCOUNT_FRACTION = 0.25


@dataclass(frozen=True, slots=True)
class ChargerProfileSpec:
    id: ChargerId
    label: str
    supply_type: SupplyType
    max_power_kw: float
    base_tariff_inr_kwh: float
    gst_pct: float
    one_liner: str


CHARGER_PROFILES: dict[ChargerId, ChargerProfileSpec] = {
    "ac_home_3_3kw": ChargerProfileSpec(
        id="ac_home_3_3kw",
        label="3.3 kW Home Socket",
        supply_type="AC",
        max_power_kw=3.3,
        base_tariff_inr_kwh=DEFAULT_HOME_TARIFF_INR_KWH,
        gst_pct=0.0,
        one_liner="Draws gentle 15A home AC power overnight with minimal cell heating.",
    ),
    "ac_wallbox_7_2kw": ChargerProfileSpec(
        id="ac_wallbox_7_2kw",
        label="7.2 kW AC Wallbox",
        supply_type="AC",
        max_power_kw=7.2,
        base_tariff_inr_kwh=DEFAULT_HOME_TARIFF_INR_KWH,
        gst_pct=0.0,
        one_liner="Delivers steady wallbox AC charging capped by the onboard charger rating.",
    ),
    "dc_highway_60kw": ChargerProfileSpec(
        id="dc_highway_60kw",
        label="60 kW Highway DC",
        supply_type="DC",
        max_power_kw=60.0,
        base_tariff_inr_kwh=DEFAULT_PUBLIC_DC_TARIFF_INR_KWH,
        gst_pct=PUBLIC_DC_GST_PCT,
        one_liner="Pushes high-current DC directly into the pack with CC-CV taper.",
    ),
    "dc_ultrafast_120kw": ChargerProfileSpec(
        id="dc_ultrafast_120kw",
        label="120 kW Ultra-Fast DC",
        supply_type="DC",
        max_power_kw=120.0,
        base_tariff_inr_kwh=DEFAULT_PUBLIC_DC_TARIFF_INR_KWH,
        gst_pct=PUBLIC_DC_GST_PCT,
        one_liner="Maximizes CCS2 port intake while actively ramping liquid cooling and fans.",
    ),
}


class ChargingConfig(BaseModel):
    """User-configurable AC/DC charging session and Indian electricity tariff settings."""

    model_config = ConfigDict(extra="forbid")

    charger_id: ChargerId = "dc_highway_60kw"
    target_soc_pct: float = Field(default=80.0, ge=20.0, le=100.0)
    solar_hours_discount: bool = False
    home_tariff_inr_kwh: float = Field(default=DEFAULT_HOME_TARIFF_INR_KWH, ge=1.0, le=30.0)
    public_dc_tariff_inr_kwh: float = Field(default=DEFAULT_PUBLIC_DC_TARIFF_INR_KWH, ge=5.0, le=50.0)


@dataclass(frozen=True, slots=True)
class ChargingStepResult:
    """Outputs of a single 0.05 s charging physics & billing integration step."""

    grid_power_kw: float
    pack_charge_power_kw: float
    power_to_pack_w: float
    ccs2_pin_temp_c: float
    thermal_throttling: bool
    throttle_reason: str
    effective_tariff_inr_kwh: float
    eta_80_min: float
    eta_100_min: float


def compute_effective_tariff(config: ChargingConfig) -> tuple[float, float, float]:
    """Return (base_tariff, gst_pct, effective_tariff_inr_kwh) with optional 9AM-4PM solar discount."""
    spec = CHARGER_PROFILES[config.charger_id]
    base = (
        config.home_tariff_inr_kwh
        if spec.supply_type == "AC"
        else config.public_dc_tariff_inr_kwh
    )
    discounted_base = base * (1.0 - SOLAR_HOURS_DISCOUNT_FRACTION) if config.solar_hours_discount else base
    gst_pct = spec.gst_pct
    effective = discounted_base * (1.0 + gst_pct / 100.0)
    return round(base, 2), round(gst_pct, 1), round(effective, 2)


def compute_cc_cv_taper(
    soc: float,
    supply_type: SupplyType,
    chemistry: BatteryChemistry,
    requested_c_rate: float,
) -> float:
    """Compute realistic CC-CV normalized power factor in [0, 1] as a function of SoC."""
    s = min(max(soc, 0.0), 1.0)
    if s >= 0.999:
        return 0.0

    if supply_type == "AC":
        if s <= 0.88:
            return 1.0
        frac = (s - 0.88) / 0.12
        return max(0.18, 1.0 - 0.82 * (frac ** 1.15))

    # DC fast charging CC plateau knee narrows when C-rate increases.
    c_clamped = min(max(requested_c_rate, 0.4), 2.5)
    if chemistry == "nmc":
        cc_knee = min(0.58, max(0.30, 0.72 - 0.26 * c_clamped))
        cv_end_80 = 0.46
    else:
        cc_knee = min(0.68, max(0.36, 0.86 - 0.32 * c_clamped))
        cv_end_80 = 0.56 if c_clamped < 1.1 else 0.48

    if s < 0.04:
        return 0.55 + 0.45 * (s / 0.04)
    if s <= cc_knee:
        return 1.0
    if s <= 0.80:
        progress = (s - cc_knee) / max(0.80 - cc_knee, 0.05)
        smooth = 0.5 * (1.0 - math.cos(math.pi * progress))
        return 1.0 - (1.0 - cv_end_80) * smooth
    tail = (s - 0.80) / 0.20
    return max(0.08, cv_end_80 * (1.0 - 0.83 * (tail ** 0.9)))


def _compute_thermal_derate(
    *,
    supply_type: SupplyType,
    chemistry: BatteryChemistry,
    min_mod_temp_c: float,
    max_mod_temp_c: float,
    ccs2_pin_temp_c: float,
    obc_temp_c: float,
) -> tuple[float, bool, str]:
    """Compute thermal throttling factor [0.20, 1.0] and active throttle reason."""
    factor = 1.0
    reason = ""

    if min_mod_temp_c < 15.0:
        cold_f = max(0.25, 0.25 + 0.75 * max(min_mod_temp_c, -10.0 + 10.0) / 15.0)
        if min_mod_temp_c <= 0.0:
            cold_f = max(0.22, 0.28 + 0.015 * min_mod_temp_c)
        if cold_f < factor:
            factor = cold_f
            reason = f"Cold cell protection ({min_mod_temp_c:.1f} C)"

    hot_start_c = 42.0 if chemistry == "nmc" else 46.0
    hot_limit_c = 50.0 if chemistry == "nmc" else 55.0
    if max_mod_temp_c > hot_start_c:
        hot_f = max(0.22, 1.0 - 0.78 * ((max_mod_temp_c - hot_start_c) / (hot_limit_c - hot_start_c)))
        if hot_f < factor:
            factor = hot_f
            reason = f"Battery thermal limit ({max_mod_temp_c:.1f} C)"

    if supply_type == "DC" and ccs2_pin_temp_c >= 63.0:
        pin_f = max(0.35, 1.0 - 0.65 * ((ccs2_pin_temp_c - 63.0) / 15.0))
        if pin_f < factor:
            factor = pin_f
            reason = f"CCS2 pin temp throttle ({ccs2_pin_temp_c:.1f} C)"

    if supply_type == "AC" and obc_temp_c >= 68.0:
        obc_f = max(0.35, 1.0 - 0.65 * ((obc_temp_c - 68.0) / 14.0))
        if obc_f < factor:
            factor = obc_f
            reason = f"OBC thermal derate ({obc_temp_c:.1f} C)"

    throttling = factor < 0.96
    return min(max(factor, 0.20), 1.0), throttling, reason


def compute_charge_power_at_soc(
    *,
    soc: float,
    profile: VehicleProfile,
    config: ChargingConfig,
    obc_eff: float,
    min_mod_temp_c: float,
    max_mod_temp_c: float,
    ccs2_pin_temp_c: float,
    obc_temp_c: float,
) -> tuple[float, float, bool, str]:
    """Return (grid_power_kw, pack_charge_power_kw, thermal_throttling, throttle_reason)."""
    spec = CHARGER_PROFILES[config.charger_id]
    target_soc = min(max(config.target_soc_pct / 100.0, 0.20), 1.0)
    if soc >= target_soc - 0.0005 or soc >= 0.999:
        return 0.0, 0.0, False, ""

    if spec.supply_type == "AC":
        hardware_cap_kw = min(spec.max_power_kw, profile.obc_power_kw)
        eff = min(max(obc_eff, 0.75), 0.97)
        c_rate_req = hardware_cap_kw / max(profile.pack_capacity_kwh, 1.0)
    else:
        max_pack_c_rate = 1.65 if profile.battery_chemistry == "nmc" else 1.40
        pack_accept_kw = profile.pack_capacity_kwh * max_pack_c_rate
        hardware_cap_kw = min(spec.max_power_kw, profile.dc_charge_power_kw, pack_accept_kw)
        eff = 0.96
        c_rate_req = hardware_cap_kw / max(profile.pack_capacity_kwh, 1.0)

    taper = compute_cc_cv_taper(soc, spec.supply_type, profile.battery_chemistry, c_rate_req)
    therm_factor, throttling, reason = _compute_thermal_derate(
        supply_type=spec.supply_type,
        chemistry=profile.battery_chemistry,
        min_mod_temp_c=min_mod_temp_c,
        max_mod_temp_c=max_mod_temp_c,
        ccs2_pin_temp_c=ccs2_pin_temp_c,
        obc_temp_c=obc_temp_c,
    )

    grid_kw = hardware_cap_kw * taper * therm_factor
    pack_kw = grid_kw * eff
    return grid_kw, pack_kw, throttling, reason


def estimate_charging_etas_min(
    *,
    current_soc: float,
    profile: VehicleProfile,
    config: ChargingConfig,
    obc_eff: float,
    min_mod_temp_c: float,
    max_mod_temp_c: float,
    ccs2_pin_temp_c: float,
    obc_temp_c: float,
) -> tuple[float, float]:
    """Integrate remaining CC-CV curve in 1% SoC slices to estimate (eta_80_min, eta_100_min)."""
    s = min(max(current_soc, 0.0), 1.0)
    spec = CHARGER_PROFILES[config.charger_id]
    spec = CHARGER_PROFILES[config.charger_id]
    pack_kwh = profile.pack_capacity_kwh
    if spec.supply_type == "AC":
        cap_kw = min(spec.max_power_kw, profile.obc_power_kw)
        eff = min(max(obc_eff, 0.75), 0.97)
    else:
        max_c = 1.65 if profile.battery_chemistry == "nmc" else 1.40
        cap_kw = min(spec.max_power_kw, profile.dc_charge_power_kw, pack_kwh * max_c)
        eff = 0.96
    c_req = cap_kw / max(pack_kwh, 1.0)
    therm_f, _, _ = _compute_thermal_derate(
        supply_type=spec.supply_type,
        chemistry=profile.battery_chemistry,
        min_mod_temp_c=min_mod_temp_c,
        max_mod_temp_c=max_mod_temp_c,
        ccs2_pin_temp_c=ccs2_pin_temp_c,
        obc_temp_c=obc_temp_c,
    )

    def _integrate_to(goal_soc: float) -> float:
        if s >= goal_soc:
            return 0.0
        steps = max(1, int(math.ceil((goal_soc - s) * 100.0)))
        ds = (goal_soc - s) / steps
        hours = 0.0
        for idx in range(steps):
            mid_soc = s + (idx + 0.5) * ds
            taper = compute_cc_cv_taper(mid_soc, spec.supply_type, profile.battery_chemistry, c_req)
            p_pack_kw = max(0.4, cap_kw * eff * taper * therm_f)
            hours += (ds * pack_kwh) / p_pack_kw
        return round(hours * 60.0, 1)

    return _integrate_to(0.80), _integrate_to(0.995)


def build_cc_cv_curve_preview(
    *,
    profile: VehicleProfile,
    config: ChargingConfig,
    obc_eff: float = 0.92,
) -> list[dict[str, float]]:
    """Generate a 10%..100% SoC charging power curve preview for the Charging tab chart."""
    points: list[dict[str, float]] = []
    preview_cfg = config.model_copy(update={"target_soc_pct": 100.0})
    for soc_pct in range(10, 101, 5):
        grid_kw, pack_kw, _, _ = compute_charge_power_at_soc(
            soc=soc_pct / 100.0,
            profile=profile,
            config=preview_cfg,
            obc_eff=obc_eff,
            min_mod_temp_c=28.0,
            max_mod_temp_c=32.0,
            ccs2_pin_temp_c=35.0,
            obc_temp_c=35.0,
        )
        points.append(
            {
                "soc_pct": float(soc_pct),
                "grid_kw": round(grid_kw, 2),
                "pack_kw": round(pack_kw, 2),
            }
        )
    return points


class ChargingSessionController:
    """Tracks live CCS2 connector pin thermal dynamics, cumulative energy, and INR billing."""

    def __init__(self, ambient_temp_c: float = 25.0) -> None:
        self.config = ChargingConfig()
        self.ccs2_pin_temp_c: float = ambient_temp_c
        self.energy_delivered_kwh: float = 0.0
        self.session_cost_inr: float = 0.0
        self.elapsed_charge_s: float = 0.0
        self.last_grid_kw: float = 0.0
        self.last_pack_kw: float = 0.0
        self.last_throttling: bool = False
        self.last_throttle_reason: str = ""
        self.last_eta_80_min: float = 0.0
        self.last_eta_100_min: float = 0.0
        self._eta_dirty: bool = True
        self._last_eta_soc: float = -1.0
        self._eta_tick: int = 0

    def reset(self, ambient_temp_c: float = 25.0) -> None:
        self.ccs2_pin_temp_c = ambient_temp_c
        self.energy_delivered_kwh = 0.0
        self.session_cost_inr = 0.0
        self.elapsed_charge_s = 0.0
        self.last_grid_kw = 0.0
        self.last_pack_kw = 0.0
        self.last_throttling = False
        self.last_throttle_reason = ""
        self.last_eta_80_min = 0.0
        self.last_eta_100_min = 0.0
        self._eta_dirty = True
        self._last_eta_soc = -1.0
        self._eta_tick = 0

    def ensure_etas(
        self,
        *,
        soc: float,
        profile: VehicleProfile,
        obc_eff: float,
        min_mod_temp_c: float,
        max_mod_temp_c: float,
        obc_temp_c: float,
        force: bool = False,
    ) -> tuple[float, float]:
        if force or self._eta_dirty or abs(soc - self._last_eta_soc) >= 0.005:
            eta_80, eta_100 = estimate_charging_etas_min(
                current_soc=soc,
                profile=profile,
                config=self.config,
                obc_eff=obc_eff,
                min_mod_temp_c=min_mod_temp_c,
                max_mod_temp_c=max_mod_temp_c,
                ccs2_pin_temp_c=self.ccs2_pin_temp_c,
                obc_temp_c=obc_temp_c,
            )
            self.last_eta_80_min = eta_80
            self.last_eta_100_min = eta_100
            self._eta_dirty = False
            self._last_eta_soc = soc
        return self.last_eta_80_min, self.last_eta_100_min

    def update_config(
        self,
        *,
        charger_id: ChargerId | None = None,
        target_soc_pct: float | None = None,
        solar_hours_discount: bool | None = None,
        home_tariff_inr_kwh: float | None = None,
        public_dc_tariff_inr_kwh: float | None = None,
    ) -> None:
        updates: dict[str, object] = {}
        if charger_id is not None:
            updates["charger_id"] = charger_id
        if target_soc_pct is not None:
            updates["target_soc_pct"] = min(max(target_soc_pct, 20.0), 100.0)
        if solar_hours_discount is not None:
            updates["solar_hours_discount"] = solar_hours_discount
        if home_tariff_inr_kwh is not None:
            updates["home_tariff_inr_kwh"] = min(max(home_tariff_inr_kwh, 1.0), 30.0)
        if public_dc_tariff_inr_kwh is not None:
            updates["public_dc_tariff_inr_kwh"] = min(max(public_dc_tariff_inr_kwh, 5.0), 50.0)
        if updates:
            self.config = self.config.model_copy(update=updates)
            self._eta_dirty = True

    def step(
        self,
        *,
        dt_s: float,
        active: bool,
        soc: float,
        pack_voltage_v: float,
        profile: VehicleProfile,
        ambient_temp_c: float,
        solar_load_wm2: float,
        obc_eff: float,
        min_mod_temp_c: float,
        max_mod_temp_c: float,
        obc_temp_c: float,
    ) -> ChargingStepResult:
        _, _, eff_tariff = compute_effective_tariff(self.config)
        spec = CHARGER_PROFILES[self.config.charger_id]
        self._eta_tick += 1

        if not active:
            # Cool CCS2 connector pins gently toward ambient when unplugged.
            self.ccs2_pin_temp_c += ((ambient_temp_c - self.ccs2_pin_temp_c) * 0.08) * dt_s
            self.last_grid_kw = 0.0
            self.last_pack_kw = 0.0
            self.last_throttling = False
            self.last_throttle_reason = ""
            if abs(soc - self._last_eta_soc) >= 0.005:
                self._eta_dirty = True
            return ChargingStepResult(
                grid_power_kw=0.0,
                pack_charge_power_kw=0.0,
                power_to_pack_w=0.0,
                ccs2_pin_temp_c=self.ccs2_pin_temp_c,
                thermal_throttling=False,
                throttle_reason="",
                effective_tariff_inr_kwh=eff_tariff,
                eta_80_min=self.last_eta_80_min,
                eta_100_min=self.last_eta_100_min,
            )

        grid_kw, pack_kw, throttling, reason = compute_charge_power_at_soc(
            soc=soc,
            profile=profile,
            config=self.config,
            obc_eff=obc_eff,
            min_mod_temp_c=min_mod_temp_c,
            max_mod_temp_c=max_mod_temp_c,
            ccs2_pin_temp_c=self.ccs2_pin_temp_c,
            obc_temp_c=obc_temp_c,
        )

        # CCS2 connector pin Joule heating vs port thermal rating & solar ambient soak.
        port_rating_kw = max(profile.dc_charge_power_kw, 50.0)
        pin_r_ohm = 0.0018 * (65.0 / port_rating_kw)
        charge_current_a = (grid_kw * 1000.0) / max(pack_voltage_v, 220.0)
        q_pin_w = (charge_current_a ** 2) * pin_r_ohm if spec.supply_type == "DC" else (charge_current_a ** 2) * 0.0008
        pin_sink_c = ambient_temp_c + 0.005 * solar_load_wm2
        self.ccs2_pin_temp_c += ((q_pin_w - 3.6 * (self.ccs2_pin_temp_c - pin_sink_c)) / 180.0) * dt_s

        if grid_kw > 0.01:
            step_grid_kwh = (grid_kw * dt_s) / 3600.0
            self.energy_delivered_kwh += step_grid_kwh
            self.session_cost_inr += step_grid_kwh * eff_tariff
            self.elapsed_charge_s += dt_s

        eta_80, eta_100 = self.ensure_etas(
            soc=soc,
            profile=profile,
            obc_eff=obc_eff,
            min_mod_temp_c=min_mod_temp_c,
            max_mod_temp_c=max_mod_temp_c,
            obc_temp_c=obc_temp_c,
            force=self._eta_dirty or (self._eta_tick % 10 == 0),
        )

        self.last_grid_kw = grid_kw
        self.last_pack_kw = pack_kw
        self.last_throttling = throttling
        self.last_throttle_reason = reason

        return ChargingStepResult(
            grid_power_kw=grid_kw,
            pack_charge_power_kw=pack_kw,
            power_to_pack_w=pack_kw * 1000.0,
            ccs2_pin_temp_c=self.ccs2_pin_temp_c,
            thermal_throttling=throttling,
            throttle_reason=reason,
            effective_tariff_inr_kwh=eff_tariff,
            eta_80_min=eta_80,
            eta_100_min=eta_100,
        )
