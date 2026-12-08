from pydantic import BaseModel, ConfigDict, Field

from app.physics.charging import ChargerId, SupplyType
from app.physics.environment import EnvironmentPresetId, HvacMode, RoadSurfaceId
from app.physics.parts_health import AnyDesignPartId, PartId, PartStatus, SubsystemGroup
from app.physics.profiles import VehiclePresetId


class PartTelemetrySchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    part_id: PartId
    name: str
    subsystem: SubsystemGroup
    health_pct: float = Field(ge=0.0, le=100.0)
    temp_c: float
    stress_pct: float = Field(ge=0.0, le=100.0)
    wear_rate: float = Field(ge=0.0)
    status: PartStatus
    efficiency_pct: float = Field(ge=0.0, le=100.0)
    active_spec: str
    dtc_codes: list[str]
    metrics: dict[str, float]


class VehicleHealthResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    vehicle_health_score: float = Field(ge=0.0, le=100.0)
    active_dtc_alerts: list[str]
    subsystem_scores: dict[str, float]
    part_count: int
    timestamp_s: float


class DesignPartTelemetrySchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    part_id: AnyDesignPartId
    name: str
    subsystem: SubsystemGroup
    health_pct: float = Field(ge=0.0, le=100.0)
    temp_c: float
    stress_pct: float = Field(ge=0.0, le=100.0)
    wear_rate: float = Field(ge=0.0)
    status: PartStatus
    efficiency_pct: float = Field(ge=0.0, le=100.0)
    active_spec: str
    dtc_codes: list[str]
    metrics: dict[str, float]


class AllPartsHealthListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    vehicle_health_score: float = Field(ge=0.0, le=100.0)
    total_parts: int
    parts: list[DesignPartTelemetrySchema]


class PartsHealthListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    vehicle_health_score: float = Field(ge=0.0, le=100.0)
    parts: list[PartTelemetrySchema]


class PartDetailResponse(PartTelemetrySchema):
    operating_limits: dict[str, float]
    active_spec_label: str
    recommended_action: str
    fault_injected: bool


class PartInspectCheck(BaseModel):
    model_config = ConfigDict(extra="forbid")

    check: str
    status: str
    measured: str
    limit: str


class PartInspectResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    part_id: PartId
    name: str
    overall_result: str
    checks: list[PartInspectCheck]
    recommended_action: str


class EnvironmentTelemetrySchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ambient_temp_c: float
    humidity_pct: float
    wind_speed_kmh: float
    wind_heading_deg: float
    road_surface: RoadSurfaceId
    friction_mu: float
    precipitation_mmh: float
    altitude_m: float
    air_density_kgm3: float
    hvac_setpoint_c: float
    solar_load_wm2: float
    hvac_mode: HvacMode
    hvac_power_kw: float


class RoadSurfaceMeta(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: RoadSurfaceId
    label: str
    friction_mu: float
    rolling_mult: float
    roughness_index: float


class EnvironmentResponse(EnvironmentTelemetrySchema):
    road_surfaces: list[RoadSurfaceMeta]
    hvac_modes: list[dict[str, str]]
    bounds: dict[str, list[float]]


class EnvironmentUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ambient_temp_c: float | None = Field(default=None, ge=-20.0, le=55.0)
    humidity_pct: float | None = Field(default=None, ge=5.0, le=100.0)
    wind_speed_kmh: float | None = Field(default=None, ge=-60.0, le=90.0)
    wind_heading_deg: float | None = Field(default=None, ge=0.0, le=360.0)
    road_surface: RoadSurfaceId | None = None
    precipitation_mmh: float | None = Field(default=None, ge=0.0, le=150.0)
    altitude_m: float | None = Field(default=None, ge=0.0, le=5000.0)
    hvac_setpoint_c: float | None = Field(default=None, ge=16.0, le=28.0)
    solar_load_wm2: float | None = Field(default=None, ge=0.0, le=1200.0)
    hvac_mode: HvacMode | None = None
    preset_id: EnvironmentPresetId | None = None


class EnvironmentPresetInfo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: EnvironmentPresetId
    label: str
    description: str
    config: dict[str, object]


class EnvironmentPresetsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    presets: list[EnvironmentPresetInfo]


class DesignSpecMeta(BaseModel):
    model_config = ConfigDict(extra="forbid")

    spec_id: str
    label: str
    summary: str
    mass_delta_kg: float
    cost_delta_usd: float
    efficiency_delta_pct: float


class DesignPartCatalogItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    part_id: PartId
    name: str
    subsystem: SubsystemGroup
    default_spec: str
    dtc_alert: str
    fault_label: str
    fault_detail: str
    specs: list[DesignSpecMeta]


class DesignCatalogResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    parts: list[DesignPartCatalogItem]


class DesignApplyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    part_specs: dict[PartId, str] = Field(default_factory=dict)
    preset_id: VehiclePresetId | None = None


class DesignApplyResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: str
    applied_specs: dict[PartId, str]
    mass_delta_kg: float
    vehicle_health_score: float
    parts: list[PartTelemetrySchema]


class ChargerProfileInfo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: ChargerId
    label: str
    supply_type: SupplyType
    max_power_kw: float
    base_tariff_inr_kwh: float
    gst_pct: float
    one_liner: str


class ChargingCurvePoint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    soc_pct: float
    grid_kw: float
    pack_kw: float


class ChargingConfigUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    charger_id: ChargerId | None = None
    target_soc_pct: float | None = Field(default=None, ge=20.0, le=100.0)
    solar_hours_discount: bool | None = None
    home_tariff_inr_kwh: float | None = Field(default=None, ge=1.0, le=30.0)
    public_dc_tariff_inr_kwh: float | None = Field(default=None, ge=5.0, le=50.0)
    active: bool | None = None
    reset_session: bool = False
    soc_pct: float | None = Field(default=None, ge=5.0, le=100.0)


class ChargingProfilesResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profiles: list[ChargerProfileInfo]
    vehicle_obc_kw: float
    vehicle_dc_port_kw: float
    current: dict[str, object]
    cc_cv_curve: list[ChargingCurvePoint]
