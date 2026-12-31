import type {
  DesignCategoryId,
  DesignPartId,
  OperatingTempRange,
  PartDimensionsMm,
  SubComponentSpec,
  VehicleProportions,
  VehicleVisualArchitecture,
} from '../../types/telemetry'

export interface DesignV2CategoryMeta {
  category_id: DesignCategoryId
  label: string
  description: string
  part_ids: DesignPartId[]
  parts_count: number
}

export interface DesignV2PartOption {
  spec_id: string
  label: string
  plain_summary: string
  india_tip: string
  badge: string
  mass_kg: number
  cost_inr_lakhs: number
  efficiency_delta_pct: number
  thermal_rating: string
  compatible_voltage_range: [number, number]
}

export interface DesignV2PartItem {
  part_id: DesignPartId
  name: string
  category_id: DesignCategoryId
  category_label: string
  subsystem?: string
  plain_role: string
  default_spec: string
  legacy_part_id: string | null
  dimensions_mm?: PartDimensionsMm
  material_spec?: string
  operating_temp_c?: OperatingTempRange
  mount_zone?: string
  sub_components?: SubComponentSpec[]
  inspection_notes?: string
  options: DesignV2PartOption[]
}

export interface DesignV2CatalogResponse {
  total_categories: number
  total_parts: number
  categories: DesignV2CategoryMeta[]
  parts: DesignV2PartItem[]
}

export interface DesignV2Prototype {
  prototype_id: string
  name: string
  manufacturer: string
  badge: string
  tagline: string
  platform: string
  proportions: VehicleProportions
  pack_capacity_kwh: number
  nominal_voltage_v: number
  motor_power_kw: number
  motor_torque_nm: number
  dc_fast_charge_kw: number
  dc_10_80_min: number
  claimed_range_km: number
  claimed_0_100_s: number
  drag_coefficient: number
  frontal_area_m2: number
  selected_parts: Record<DesignPartId, string>
  visual_architecture?: VehicleVisualArchitecture
}

export interface DesignV2PrototypesResponse {
  total_prototypes: number
  prototypes: DesignV2Prototype[]
}

export interface DesignV2CategoryBomCount {
  category_id: DesignCategoryId
  label: string
  installed: number
  total: number
}

export interface DesignV2BomSummary {
  installed_parts_count: number
  total_parts_count: number
  category_counts: DesignV2CategoryBomCount[]
  total_curb_mass_kg: number
  estimated_cost_inr_lakhs: number
  missing_part_ids: string[]
  invalid_part_specs: Record<string, string>
}

export interface DesignV2VehicleSpecs {
  prototype_id: string | null
  body_style: VehicleProportions['body_style']
  pack_capacity_kwh: number
  nominal_voltage_v: number
  motor_power_kw: number
  motor_torque_nm: number
  dc_fast_charge_kw: number
  claimed_range_km: number
  drag_coefficient: number
  frontal_area_m2: number
  wheelbase_mm: number
  ground_clearance_mm: number
  net_efficiency_delta_pct: number
  extra_aux_load_w: number
}

export interface DesignV2CompatibilityIssue {
  code: string
  severity: 'WARN' | 'ERROR'
  part_ids: string[]
  message: string
  suggested_fix: Record<string, string>
}

export interface DesignV2ValidationResult {
  compatible: boolean
  status: 'COMPATIBLE' | 'WARNING' | 'INCOMPATIBLE'
  bom: DesignV2BomSummary
  vehicle_specs: DesignV2VehicleSpecs
  proportions: VehicleProportions
  warnings: DesignV2CompatibilityIssue[]
  plain_english_tips: string[]
  auto_fix_patch: Record<string, string>
}

export interface DesignV2SimulatorProfile {
  profile_id: string
  mass_kg: number
  drag_coefficient: number
  frontal_area_m2: number
  pack_capacity_kwh: number
  nominal_voltage_v: number
  peak_power_kw: number
  peak_torque_nm: number
  soc_pct: number
  wheel_radius_m?: number
  battery_chemistry?: 'lfp' | 'nmc'
  visual_architecture?: VehicleVisualArchitecture
}

export interface DesignV2StateResponse {
  prototype_id: string | null
  selected_parts: Record<DesignPartId, string>
  bom: DesignV2BomSummary
  validation: DesignV2ValidationResult
  vehicle_specs: DesignV2VehicleSpecs
  proportions: VehicleProportions
  visual_architecture?: VehicleVisualArchitecture
  simulator_profile: DesignV2SimulatorProfile
  applied_legacy_specs?: Record<string, string>
}

export interface DesignV2ApplyResponse {
  status: string
  prototype_id: string | null
  selected_parts: Record<DesignPartId, string>
  bom: DesignV2BomSummary
  validation: DesignV2ValidationResult
  vehicle_specs: DesignV2VehicleSpecs
  proportions: VehicleProportions
  visual_architecture?: VehicleVisualArchitecture
  simulator_profile: DesignV2SimulatorProfile
  applied_legacy_specs: Record<string, string>
}

export type BenchmarkStatus = 'PASS' | 'WARN' | 'FAIL'

export interface DesignV2TestMetric {
  benchmark_id: string
  name: string
  status: BenchmarkStatus
  measured_value: number
  unit: string
  target_label: string
  baseline_value: number
  delta_value: number
  delta_summary: string
  plain_summary: string
  details: Record<string, number>
}

export interface DesignV2BaselineComparison {
  baseline_prototype_id: string
  baseline_name: string
  accel_0_100_delta_s: number
  range_delta_km: number
  peak_battery_temp_delta_c: number
  clearance_score_delta: number
  curb_mass_delta_kg: number
  cost_delta_inr_lakhs: number
}

export interface DesignV2TestBenchResult {
  overall_status: BenchmarkStatus
  execution_time_ms: number
  baseline_prototype_id: string
  baseline_name: string
  bom: DesignV2BomSummary
  vehicle_specs: DesignV2VehicleSpecs
  benchmarks: DesignV2TestMetric[]
  baseline_comparison: DesignV2BaselineComparison
}

export interface GarageBuildRecord {
  build_id: string
  name: string
  notes: string
  prototype_id: string | null
  body_style: VehicleProportions['body_style']
  selected_parts: Partial<Record<DesignPartId, string>>
  compatible: boolean
  validation_status: 'COMPATIBLE' | 'WARNING' | 'INCOMPATIBLE'
  bom: DesignV2BomSummary
  vehicle_specs: DesignV2VehicleSpecs
  proportions: VehicleProportions
  test_bench: DesignV2TestBenchResult | null
  created_at: string
  updated_at: string
}

export interface GarageListResponse {
  total_builds: number
  builds: GarageBuildRecord[]
}
