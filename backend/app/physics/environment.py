import math
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

RoadSurfaceId = Literal["dry_asphalt", "wet_monsoon", "gravel_rough", "snow_ice"]
HvacMode = Literal["off", "eco", "comfort", "defrost"]
EnvironmentPresetId = Literal[
    "nominal_city",
    "indian_summer_heatwave",
    "monsoon_ghat",
    "himalayan_winter",
    "rough_highway_headwind",
]


@dataclass(frozen=True, slots=True)
class RoadSurfaceSpec:
    id: RoadSurfaceId
    label: str
    friction_mu: float
    rolling_mult: float
    roughness_index: float


ROAD_SURFACES: dict[RoadSurfaceId, RoadSurfaceSpec] = {
    "dry_asphalt": RoadSurfaceSpec(
        id="dry_asphalt",
        label="Dry Asphalt",
        friction_mu=0.92,
        rolling_mult=1.00,
        roughness_index=0.12,
    ),
    "wet_monsoon": RoadSurfaceSpec(
        id="wet_monsoon",
        label="Wet Monsoon",
        friction_mu=0.45,
        rolling_mult=1.20,
        roughness_index=0.22,
    ),
    "gravel_rough": RoadSurfaceSpec(
        id="gravel_rough",
        label="Rough Gravel",
        friction_mu=0.55,
        rolling_mult=1.48,
        roughness_index=0.78,
    ),
    "snow_ice": RoadSurfaceSpec(
        id="snow_ice",
        label="Snow / Ice",
        friction_mu=0.26,
        rolling_mult=1.35,
        roughness_index=0.45,
    ),
}

SURFACE_ALIASES: dict[str, RoadSurfaceId] = {
    "dry_asphalt": "dry_asphalt",
    "wet_monsoon": "wet_monsoon",
    "wet_asphalt": "wet_monsoon",
    "gravel_rough": "gravel_rough",
    "snow_ice": "snow_ice",
}

HVAC_MODE_SCALE: dict[HvacMode, float] = {
    "off": 0.0,
    "eco": 0.55,
    "comfort": 1.0,
    "defrost": 1.55,
}


class EnvironmentConfig(BaseModel):
    """Environmental boundary conditions, altitude, road surface, and cabin HVAC settings."""

    model_config = ConfigDict(extra="forbid")

    ambient_temp_c: float = Field(default=25.0, ge=-20.0, le=55.0)
    humidity_pct: float = Field(default=45.0, ge=5.0, le=100.0)
    wind_speed_kmh: float = Field(default=0.0, ge=-60.0, le=90.0)
    wind_heading_deg: float = Field(default=0.0, ge=0.0, le=360.0)
    road_surface: RoadSurfaceId = "dry_asphalt"
    precipitation_mmh: float = Field(default=0.0, ge=0.0, le=150.0)
    altitude_m: float = Field(default=0.0, ge=0.0, le=5000.0)
    hvac_setpoint_c: float = Field(default=22.0, ge=16.0, le=28.0)
    solar_load_wm2: float = Field(default=0.0, ge=0.0, le=1200.0)
    hvac_mode: HvacMode = "off"


@dataclass(frozen=True, slots=True)
class EnvironmentPresetSpec:
    id: EnvironmentPresetId
    label: str
    description: str
    config: EnvironmentConfig


ENVIRONMENT_PRESETS: dict[EnvironmentPresetId, EnvironmentPresetSpec] = {
    "nominal_city": EnvironmentPresetSpec(
        id="nominal_city",
        label="Nominal City",
        description="25 C dry asphalt at 150 m elevation with mild Eco HVAC",
        config=EnvironmentConfig(
            ambient_temp_c=25.0,
            humidity_pct=45.0,
            wind_speed_kmh=4.0,
            wind_heading_deg=0.0,
            road_surface="dry_asphalt",
            precipitation_mmh=0.0,
            altitude_m=150.0,
            hvac_setpoint_c=22.0,
            solar_load_wm2=240.0,
            hvac_mode="eco",
        ),
    ),
    "indian_summer_heatwave": EnvironmentPresetSpec(
        id="indian_summer_heatwave",
        label="Indian Summer Heatwave",
        description="46 C dry heat, 1050 W/m2 solar irradiance, heavy cabin A/C load",
        config=EnvironmentConfig(
            ambient_temp_c=46.0,
            humidity_pct=28.0,
            wind_speed_kmh=15.0,
            wind_heading_deg=0.0,
            road_surface="dry_asphalt",
            precipitation_mmh=0.0,
            altitude_m=220.0,
            hvac_setpoint_c=21.0,
            solar_load_wm2=1050.0,
            hvac_mode="comfort",
        ),
    ),
    "monsoon_ghat": EnvironmentPresetSpec(
        id="monsoon_ghat",
        label="Monsoon Ghat",
        description="Heavy 55 mm/h rain, slick low-mu wet monsoon surface and defrost load",
        config=EnvironmentConfig(
            ambient_temp_c=24.0,
            humidity_pct=96.0,
            wind_speed_kmh=24.0,
            wind_heading_deg=20.0,
            road_surface="wet_monsoon",
            precipitation_mmh=55.0,
            altitude_m=950.0,
            hvac_setpoint_c=22.0,
            solar_load_wm2=90.0,
            hvac_mode="defrost",
        ),
    ),
    "himalayan_winter": EnvironmentPresetSpec(
        id="himalayan_winter",
        label="Himalayan Winter",
        description="-5 C sub-zero air at 3200 m altitude, snow/ice surface and cold ESR spike",
        config=EnvironmentConfig(
            ambient_temp_c=-5.0,
            humidity_pct=74.0,
            wind_speed_kmh=22.0,
            wind_heading_deg=15.0,
            road_surface="snow_ice",
            precipitation_mmh=14.0,
            altitude_m=3200.0,
            hvac_setpoint_c=23.0,
            solar_load_wm2=320.0,
            hvac_mode="defrost",
        ),
    ),
    "rough_highway_headwind": EnvironmentPresetSpec(
        id="rough_highway_headwind",
        label="Rough Highway Headwind",
        description="35 km/h direct headwind on rough aggregate highway",
        config=EnvironmentConfig(
            ambient_temp_c=31.0,
            humidity_pct=48.0,
            wind_speed_kmh=35.0,
            wind_heading_deg=0.0,
            road_surface="gravel_rough",
            precipitation_mmh=0.0,
            altitude_m=550.0,
            hvac_setpoint_c=22.0,
            solar_load_wm2=640.0,
            hvac_mode="eco",
        ),
    ),
}


def compute_barometric_pressure_pa(altitude_m: float) -> float:
    """ISA tropospheric barometric pressure at altitude_m."""
    h = min(max(altitude_m, 0.0), 11_000.0)
    return 101_325.0 * ((1.0 - 2.25577e-5 * h) ** 5.25588)


def compute_moist_air_density(
    altitude_m: float,
    ambient_temp_c: float,
    humidity_pct: float = 45.0,
) -> float:
    """Compute barometric altitude and moisture-adjusted air density (kg/m^3)."""
    t_c = min(max(ambient_temp_c, -30.0), 60.0)
    t_k = t_c + 273.15
    p_total = compute_barometric_pressure_pa(altitude_m)
    sat_vapor_pa = 611.21 * math.exp((18.678 - t_c / 234.5) * (t_c / (257.14 + t_c)))
    vapor_pa = min(max(humidity_pct / 100.0, 0.0), 1.0) * sat_vapor_pa
    dry_pa = max(p_total - vapor_pa, 1000.0)
    return (dry_pa / (287.058 * t_k)) + (vapor_pa / (461.495 * t_k))


def compute_effective_wind_mps(wind_speed_kmh: float, wind_heading_deg: float) -> float:
    """Resolve longitudinal headwind component (+ headwind, - tailwind) in m/s."""
    return (wind_speed_kmh / 3.6) * math.cos(math.radians(wind_heading_deg))


def compute_effective_friction_mu(
    road_surface: RoadSurfaceId,
    precipitation_mmh: float,
    tire_grip_mult: float = 1.0,
) -> float:
    """Compute effective road friction mu accounting for surface film water and tyre compound."""
    base_mu = ROAD_SURFACES[road_surface].friction_mu
    rain_penalty = min(0.18, max(0.0, precipitation_mmh) * 0.0022) if road_surface in ("dry_asphalt", "wet_monsoon") else min(0.08, max(0.0, precipitation_mmh) * 0.001)
    return max(0.15, (base_mu - rain_penalty) * tire_grip_mult)


def compute_hvac_power_w(
    ambient_temp_c: float,
    humidity_pct: float,
    hvac_setpoint_c: float,
    solar_load_wm2: float,
    hvac_mode: HvacMode,
    hvac_cop: float,
) -> float:
    """Compute auxiliary HVAC compressor/heater plus thermal preconditioning electrical load in Watts."""
    mode_scale = HVAC_MODE_SCALE[hvac_mode]
    if mode_scale <= 0.0:
        return 0.0

    delta_t = abs(ambient_temp_c - hvac_setpoint_c)
    humidity_factor = 1.0 + 0.35 * (humidity_pct / 100.0)
    solar_gain_w = max(0.0, solar_load_wm2) * (0.90 if ambient_temp_c >= hvac_setpoint_c - 3.0 else -0.25)
    precondition_w = 1450.0 if ambient_temp_c < 2.0 else (450.0 if ambient_temp_c > 38.0 else 0.0)
    cold_cop_penalty = 0.56 if ambient_temp_c <= 0.0 else (0.78 if ambient_temp_c < 8.0 else 1.0)
    eff_cop = max(hvac_cop * cold_cop_penalty, 0.85)
    thermal_load_w = max(380.0, (620.0 + 185.0 * delta_t + solar_gain_w) * humidity_factor * mode_scale)
    return min(max((thermal_load_w / eff_cop) + precondition_w * mode_scale, 180.0), 8_500.0)
