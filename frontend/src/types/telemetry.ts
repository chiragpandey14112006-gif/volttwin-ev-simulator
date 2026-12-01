export interface ModuleTelemetry {
  id: number
  temp_c: number
  voltage_v: number
  resistance_mohm: number
}

export type PartId =
  | 'battery_pack'
  | 'bms_controller'
  | 'obc_charger'
  | 'traction_inverter'
  | 'dcdc_converter'
  | 'hv_busbar_harness'
  | 'pmsm_motor'
  | 'cooling_loop'
  | 'hvac_heat_pump'
  | 'brake_system'
  | 'suspension_struts'
  | 'tyres_hubs'

export type DesignCategoryId =
  | 'energy_charging'
  | 'powertrain_drive'
  | 'power_electronics'
  | 'thermal_cabin'
  | 'chassis_brakes'
  | 'body_safety'

export type DesignPartId =
  | PartId
  | 'ccs2_charge_port'
  | 'reduction_gearbox'
  | 'vcu_controller'
  | 'hv_pdu_junction'
  | 'aux_12v_battery'
  | 'radiator_fan_module'
  | 'battery_thermal_plate'
  | 'abs_esp_module'
  | 'body_safety_cage'
  | 'underbody_skid_plate'
  | 'eps_steering_rack'
  | 'adas_tcu_suite'

export type BodyStyle = 'micro_suv' | 'compact_suv' | 'midsize_suv'

export interface VehicleProportions {
  body_style: BodyStyle
  length_mm: number
  width_mm: number
  height_mm: number
  wheelbase_mm: number
  ground_clearance_mm: number
}

export const LEGACY_PART_IDS: ReadonlySet<PartId> = new Set<PartId>([
  'battery_pack',
  'bms_controller',
  'obc_charger',
  'traction_inverter',
  'dcdc_converter',
  'hv_busbar_harness',
  'pmsm_motor',
  'cooling_loop',
  'hvac_heat_pump',
  'brake_system',
  'suspension_struts',
  'tyres_hubs',
])

export function isLegacyPartId(id: string): id is PartId {
  return LEGACY_PART_IDS.has(id as PartId)
}

export type SubsystemGroup =
  | 'Energy Storage'
  | 'Power Electronics'
  | 'Drivetrain & Thermal'
  | 'Chassis & Friction'

export type PartStatus = 'NOMINAL' | 'ELEVATED' | 'DEGRADED' | 'CRITICAL'

export type RoadSurfaceId = 'dry_asphalt' | 'wet_monsoon' | 'gravel_rough' | 'snow_ice'
export type HvacMode = 'off' | 'eco' | 'comfort' | 'defrost'
export type EnvironmentPresetId =
  | 'nominal_city'
  | 'indian_summer_heatwave'
  | 'monsoon_ghat'
  | 'himalayan_winter'
  | 'rough_highway_headwind'

export interface EnvironmentTelemetry {
  ambient_temp_c: number
  humidity_pct: number
  wind_speed_kmh: number
  wind_heading_deg: number
  road_surface: RoadSurfaceId
  friction_mu: number
  precipitation_mmh: number
  altitude_m: number
  air_density_kgm3: number
  hvac_setpoint_c: number
  solar_load_wm2: number
  hvac_mode: HvacMode
  hvac_power_kw: number
}

export interface PartTelemetry {
  part_id: PartId
  name: string
  subsystem: SubsystemGroup
  health_pct: number
  temp_c: number
  stress_pct: number
  wear_rate: number
  status: PartStatus
  efficiency_pct: number
  active_spec: string
  dtc_codes: string[]
  metrics: Record<string, number>
}

export interface TelemetryFrame {
  session_id?: string
  timestamp: number
  speed_kmh: number
  grade_pct: number
  motor_power_kw: number
  regen_power_kw: number
  torque_nm: number
  motor_rpm: number
  pack_voltage_v: number
  pack_current_a: number
  soc_pct: number
  remaining_range_km: number
  thermal_risk_score: number
  active_faults: string[]
  modules: ModuleTelemetry[]
  environment: EnvironmentTelemetry
  parts: PartTelemetry[]
  vehicle_health_score: number
  active_dtc_alerts: string[]
}

export type WorkbenchTab = 'overview' | 'parts' | 'environment' | 'faults' | 'design'

export type VehiclePresetId = 'compact_suv_30' | 'compact_suv_45' | 'custom'
export type RouteId = 'urban_stop_go' | 'expressway_cruise' | 'ghat_climb'
export type DriveMode = 'route' | 'manual'
export type SpeedMultiplier = 0.5 | 1 | 2 | 5
export type RegenLevel = 0 | 1 | 2 | 3
export type FaultName = 'coolant_pump_failure' | 'hot_cell_mod04' | 'aggressive_thermal_load'
export type ConnectionStatus = 'LIVE' | 'RECONNECTING'

export interface CustomVehicleParams {
  mass_kg: number
  drag_coefficient: number
  frontal_area_m2?: number
  pack_capacity_kwh: number
  nominal_voltage_v: number
  peak_power_kw?: number
  peak_torque_nm?: number
  initial_soc_pct?: number
}

export interface DesignSpecMeta {
  spec_id: string
  label: string
  summary: string
  mass_delta_kg: number
  cost_delta_usd: number
  efficiency_delta_pct: number
}

export interface DesignPartCatalogItem {
  part_id: PartId
  name: string
  subsystem: SubsystemGroup
  default_spec: string
  dtc_alert: string
  fault_label: string
  fault_detail: string
  specs: DesignSpecMeta[]
}

export interface DesignCatalogResponse {
  parts: DesignPartCatalogItem[]
}

export interface RoadSurfaceOption {
  id: RoadSurfaceId
  label: string
  friction_mu: number
  rolling_mult: number
  roughness_index: number
}

export interface HvacModeOption {
  id: HvacMode
  label: string
}

export interface EnvironmentOptionsResponse {
  road_surfaces: RoadSurfaceOption[]
  hvac_modes: HvacModeOption[]
  bounds: Record<string, [number, number]>
}

export interface EnvironmentPresetInfo {
  id: EnvironmentPresetId
  label: string
  description: string
  config: {
    ambient_temp_c: number
    humidity_pct: number
    wind_speed_kmh: number
    wind_heading_deg: number
    road_surface: RoadSurfaceId
    precipitation_mmh: number
    altitude_m: number
    hvac_setpoint_c: number
    solar_load_wm2: number
    hvac_mode: HvacMode
  }
}

export interface EnvironmentPresetsResponse {
  presets: EnvironmentPresetInfo[]
}

export interface PresetSpec {
  id: Exclude<VehiclePresetId, 'custom'>
  label: string
  pack_capacity_kwh: number
  nominal_voltage_v: number
  mass_kg: number
  drag_coefficient: number
  frontal_area_m2: number
  peak_power_kw: number
  peak_torque_nm: number
  ambient_temp_c: number
}

export interface PresetsResponse {
  presets: PresetSpec[]
  custom_bounds: Record<string, [number, number]>
}

export interface RoutePoint {
  distance_m: number
  elevation_m: number
  grade_pct: number
  target_speed_kmh: number
}

export interface RouteSpec {
  id: RouteId
  label: string
  description: string
  length_m: number
  points: RoutePoint[]
}

export interface RoutesResponse {
  routes: RouteSpec[]
}

export interface ModelMetricsResponse {
  cv_scheme: string
  num_runs: number
  num_samples: number
  positive_risk_rate: number
  thermal_risk_model: {
    roc_auc: number
    f1_score: number
  }
  dynamic_range_model: {
    mae_km: number
    rmse_km: number
    r2: number
  }
}

export interface TelemetryHistoryPoint {
  timestamp: number
  pack_voltage_v: number
  pack_current_a: number
  motor_power_kw: number
  regen_power_kw: number
  thermal_risk_score: number
}

export type EventSeverity = 'nominal' | 'warn' | 'critical'

export interface EventLogEntry {
  id: number
  timestamp_s: number
  severity: EventSeverity
  source: string
  message: string
}
