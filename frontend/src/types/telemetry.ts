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

export type BodyArchetype =
  | 'compact_suv'
  | 'coupe_suv'
  | 'hatchback'
  | 'fastback_sedan'
  | 'micro_ev'
  | 'pickup_utility'

export type FrontFasciaStyle =
  | 'split_drl_suv'
  | 'cyber_blade_coupe'
  | 'urban_c_bracket'
  | 'aero_splitter_sedan'
  | 'pixel_bar_city'
  | 'skid_grille_utility'

export type WheelSpokeStyle =
  | 'aero_turbine_5'
  | 'twin_blade_sport'
  | 'urban_spiral_4'
  | 'flush_aero_disc'
  | 'compact_steel_cap'
  | 'rugged_6spoke'

export type PaintFinishPreset =
  | 'cobalt_steel_metallic'
  | 'stealth_slate_metallic'
  | 'satin_graphite_matte'
  | 'obsidian_clearcoat'
  | 'arctic_titanium_pearl'
  | 'desert_bronze_metallic'

export type AeroPackage =
  | 'active_suv_cladding'
  | 'fastback_ducktail'
  | 'urban_hatch_spoiler'
  | 'active_diffuser_splitter'
  | 'city_flush_aero'
  | 'heavy_skid_utility'

export interface VehicleVisualArchitecture {
  body_archetype: BodyArchetype
  wheelbase_mm: number
  track_width_mm: number
  ground_clearance_mm: number
  roof_height_mm: number
  front_fascia_style: FrontFasciaStyle
  wheel_spoke_style: WheelSpokeStyle
  paint_finish_preset: PaintFinishPreset
  aero_package: AeroPackage
}

export interface VehicleProportions {
  body_style: BodyStyle
  body_archetype?: BodyArchetype
  length_mm: number
  width_mm: number
  height_mm: number
  wheelbase_mm: number
  track_width_mm?: number
  ground_clearance_mm: number
  roof_height_mm?: number
  front_fascia_style?: FrontFasciaStyle
  wheel_spoke_style?: WheelSpokeStyle
  paint_finish_preset?: PaintFinishPreset
  aero_package?: AeroPackage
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

export interface DesignPartTelemetry {
  part_id: DesignPartId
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

export type ChargerId =
  | 'ac_home_3_3kw'
  | 'ac_wallbox_7_2kw'
  | 'dc_highway_60kw'
  | 'dc_ultrafast_120kw'

export type SupplyType = 'AC' | 'DC'

export interface ChargingTelemetry {
  is_charging: boolean
  charger_id: ChargerId
  charger_label: string
  supply_type: SupplyType
  charger_max_kw: number
  vehicle_limit_kw: number
  grid_power_kw: number
  pack_charge_power_kw: number
  target_soc_pct: number
  eta_80_min: number
  eta_100_min: number
  ccs2_pin_temp_c: number
  thermal_throttling: boolean
  throttle_reason: string
  energy_delivered_kwh: number
  session_cost_inr: number
  base_tariff_inr_kwh: number
  gst_pct: number
  effective_tariff_inr_kwh: number
  solar_hours_discount: boolean
  elapsed_charge_s: number
}

export interface ChargerProfileMeta {
  id: ChargerId
  label: string
  supply_type: SupplyType
  max_power_kw: number
  base_tariff_inr_kwh: number
  gst_pct: number
  one_liner: string
}

export interface ChargingCurvePoint {
  soc_pct: number
  grid_kw: number
  pack_kw: number
}

export interface ChargingProfilesResponse {
  profiles: ChargerProfileMeta[]
  vehicle_obc_kw: number
  vehicle_dc_port_kw: number
  current: ChargingTelemetry
  cc_cv_curve: ChargingCurvePoint[]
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
  all_parts?: DesignPartTelemetry[]
  vehicle_health_score: number
  active_dtc_alerts: string[]
  charging: ChargingTelemetry
  visual_architecture?: VehicleVisualArchitecture
}

export type WorkbenchTab =
  | 'overview'
  | 'parts'
  | 'environment'
  | 'faults'
  | 'charging'
  | 'economics'
  | 'compare'
  | 'design'

export type VehiclePresetId = 'compact_suv_30' | 'compact_suv_45' | 'custom'
export type RouteId =
  | 'urban_stop_go'
  | 'expressway_cruise'
  | 'ghat_climb'
  | 'mumbai_pune_corridor'
  | 'bengaluru_orr_traffic'
  | 'delhi_jaipur_nh48'
  | 'manali_rohtang_climb'
export type ClimateZoneId = 'mild' | 'hot_indian_summer' | 'himalayan_winter'
export type DriveMode = 'route' | 'manual' | 'charging'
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

export interface PartDimensionsMm {
  length_mm: number
  width_mm: number
  height_mm: number
}

export interface OperatingTempRange {
  min_c: number
  max_c: number
  nominal_c: number
}

export interface SubComponentSpec {
  sub_id: string
  name: string
  material: string
  role: string
  inspection_check: string
}

export interface BenchBoxDimensionsMm {
  lengthMm: number
  widthMm: number
  heightMm: number
}

export interface PartBenchSceneInfo {
  partId: DesignPartId
  partName: string
  liveDimensionsMm: BenchBoxDimensionsMm
  subComponentNames3D: string[]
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
  visual_architecture?: VehicleVisualArchitecture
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
  short_label?: string
  region?: string
  description: string
  one_liner?: string
  length_m: number
  min_elevation_m?: number
  max_elevation_m?: number
  elevation_gain_m?: number
  peak_grade_pct?: number
  avg_speed_kmh?: number
  points: RoutePoint[]
}

export interface TcoCalculationRequest {
  pack_capacity_kwh: number
  battery_chemistry: 'lfp' | 'nmc'
  vehicle_efficiency_wh_per_km: number
  ev_price_inr_lakhs: number
  ice_comparable_price_inr_lakhs: number
  monthly_km: number
  home_charge_share_pct: number
  home_tariff_inr_kwh: number
  public_dc_tariff_inr_kwh: number
  public_dc_gst_pct: number
  solar_hours_discount: boolean
  petrol_price_inr_per_l: number
  ice_mileage_km_per_l: number
  climate_zone: ClimateZoneId
  include_maintenance_savings: boolean
}

export interface TcoYearSohPoint {
  year: number
  cumulative_km: number
  soh_pct: number
  calendar_loss_pct: number
  cycle_loss_pct: number
  effective_range_km: number
}

export interface TcoCalculationResponse {
  ev_running_cost_inr_per_km: number
  petrol_running_cost_inr_per_km: number
  savings_per_km_inr: number
  cost_per_full_charge_home_inr: number
  cost_per_full_charge_dc_inr: number
  blended_full_charge_cost_inr: number
  effective_home_tariff_inr_kwh: number
  effective_dc_tariff_inr_kwh: number
  blended_tariff_inr_kwh: number
  annual_km: number
  five_year_km: number
  five_year_ev_energy_inr: number
  five_year_petrol_fuel_inr: number
  five_year_fuel_savings_inr: number
  five_year_maint_savings_inr: number
  five_year_total_savings_inr: number
  purchase_premium_inr: number
  net_5yr_advantage_inr: number
  breakeven_km: number | null
  breakeven_months: number | null
  tailpipe_co2_avoided_kg_5yr: number
  net_co2_avoided_kg_5yr: number
  year_5_soh_pct: number
  warranty_headroom_pct: number
  soh_curve: TcoYearSohPoint[]
}

export type CompareWinnerSide = 'A' | 'B' | 'TIE'

export interface CompareBuildSummary {
  slot: 'A' | 'B'
  label: string
  prototype_id: string | null
  body_style: BodyStyle
  selected_parts: Partial<Record<DesignPartId, string>>
  compatible: boolean
  validation_status: 'COMPATIBLE' | 'WARNING' | 'INCOMPATIBLE'
  overall_benchmark_status: 'PASS' | 'WARN' | 'FAIL'
  real_world_range_km: number
  claimed_range_km: number
  price_inr_lakhs: number
  accel_0_100_s: number
  thermal_soak_temp_c: number
  thermal_safety_status: 'PASS' | 'WARN' | 'FAIL'
  thermal_delta_t_c: number
  curb_mass_kg: number
  running_cost_inr_per_km: number
  mixed_wh_per_km: number
  clearance_score: number
  dc_fast_charge_kw: number
  pack_capacity_kwh: number
  motor_power_kw: number
  composite_score: number
}

export interface CompareDeltaMetric {
  metric_id: string
  label: string
  unit: string
  higher_is_better: boolean
  a_value: number
  b_value: number
  delta_b_minus_a: number
  a_display: string
  b_display: string
  delta_display: string
  winner: CompareWinnerSide
}

export interface DesignCompareResponse {
  execution_time_ms: number
  build_a: CompareBuildSummary
  build_b: CompareBuildSummary
  deltas: CompareDeltaMetric[]
  a_wins_count: number
  b_wins_count: number
  winner: CompareWinnerSide
  winner_label: string
  winner_reason: string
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

export type MissionId =
  | 'mission_hidden_dtc_90s'
  | 'mission_budget_45c_soak'
  | 'mission_lonavala_regen_brake'
  | 'mission_himalayan_winter_range'

export type MissionStatus = 'READY' | 'ACTIVE' | 'PASSED' | 'FAILED'

export interface MissionChecklistItem {
  label: string
  met: boolean
  current_display: string
}

export interface MissionEvaluationState {
  mission_id: MissionId
  title: string
  subtitle: string
  category: string
  brief: string
  hint_one_liner: string
  target_tab: WorkbenchTab
  status: MissionStatus
  elapsed_s: number
  remaining_s: number
  time_limit_s: number
  score: number
  checklist: MissionChecklistItem[]
  status_reason: string
}

export interface MissionsSnapshotResponse {
  active_mission_id: MissionId | null
  best_scores: Record<string, number>
  missions: MissionEvaluationState[]
}

export interface CsvParseResponse {
  frame_count: number
  duration_s: number
  columns_detected: string[]
  frames: TelemetryFrame[]
}

export type AssistantBadgeTone = 'neutral' | 'info' | 'warn' | 'critical' | 'good'

export interface AssistantMetricBadge {
  label: string
  value: string
  tone: AssistantBadgeTone
}

export interface AssistantAskResponse {
  question: string
  intent: string
  engine_mode: 'deterministic_local' | 'gemini_synthesized'
  headline: string
  answer_lines: string[]
  recommendations: string[]
  evidence_badges: AssistantMetricBadge[]
  timestamp_s: number
}
