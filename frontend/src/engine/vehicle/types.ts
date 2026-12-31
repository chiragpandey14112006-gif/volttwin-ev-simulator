import type * as THREE from 'three'
import type {
  AeroPackage,
  BodyStyle,
  DesignCategoryId,
  DesignPartId,
  FrontFasciaStyle,
  PaintFinishPreset,
  VehicleProportions,
  VehicleVisualArchitecture,
  WheelSpokeStyle,
} from '../../types/telemetry'

export const WHEEL_RADIUS_M = 0.345
export const NUM_BATTERY_MODULES = 16
export const BASE_AXLE_HALF_X = 1.29
export const BASE_TRACK_HALF_Z = 0.79
export const BASE_TRACK_WIDTH_MM = 1580
export const BASE_SHELL_LENGTH_M = 4.08
export const BASE_SHELL_WIDTH_M = 1.811
export const BASE_SHELL_HEIGHT_M = 1.616
export const BASE_CLEARANCE_MM = 190

export type VehicleArchetypeId =
  | 'compact_suv'
  | 'coupe_suv'
  | 'hatchback'
  | 'fastback_sedan'
  | 'micro_ev'
  | 'pickup_utility'

export interface ArchetypeMeta {
  id: VehicleArchetypeId
  label: string
  shortLabel: string
  proportions: VehicleProportions
  architecture: VehicleVisualArchitecture
}

export const ARCHETYPE_OPTIONS: readonly ArchetypeMeta[] = [
  {
    id: 'compact_suv',
    label: 'Compact SUV',
    shortLabel: 'SUV',
    proportions: {
      body_style: 'compact_suv',
      body_archetype: 'compact_suv',
      length_mm: 4080,
      width_mm: 1811,
      height_mm: 1616,
      wheelbase_mm: 2580,
      track_width_mm: 1540,
      ground_clearance_mm: 190,
      roof_height_mm: 1616,
      front_fascia_style: 'split_drl_suv',
      wheel_spoke_style: 'aero_turbine_5',
      paint_finish_preset: 'cobalt_steel_metallic',
      aero_package: 'active_suv_cladding',
    },
    architecture: {
      body_archetype: 'compact_suv',
      wheelbase_mm: 2580,
      track_width_mm: 1540,
      ground_clearance_mm: 190,
      roof_height_mm: 1616,
      front_fascia_style: 'split_drl_suv',
      wheel_spoke_style: 'aero_turbine_5',
      paint_finish_preset: 'cobalt_steel_metallic',
      aero_package: 'active_suv_cladding',
    },
  },
  {
    id: 'coupe_suv',
    label: 'Coupé SUV',
    shortLabel: 'Coupé',
    proportions: {
      body_style: 'midsize_suv',
      body_archetype: 'coupe_suv',
      length_mm: 4420,
      width_mm: 1860,
      height_mm: 1565,
      wheelbase_mm: 2720,
      track_width_mm: 1575,
      ground_clearance_mm: 180,
      roof_height_mm: 1565,
      front_fascia_style: 'cyber_blade_coupe',
      wheel_spoke_style: 'twin_blade_sport',
      paint_finish_preset: 'stealth_slate_metallic',
      aero_package: 'fastback_ducktail',
    },
    architecture: {
      body_archetype: 'coupe_suv',
      wheelbase_mm: 2720,
      track_width_mm: 1575,
      ground_clearance_mm: 180,
      roof_height_mm: 1565,
      front_fascia_style: 'cyber_blade_coupe',
      wheel_spoke_style: 'twin_blade_sport',
      paint_finish_preset: 'stealth_slate_metallic',
      aero_package: 'fastback_ducktail',
    },
  },
  {
    id: 'hatchback',
    label: 'Hatchback',
    shortLabel: 'Hatch',
    proportions: {
      body_style: 'compact_suv',
      body_archetype: 'hatchback',
      length_mm: 3820,
      width_mm: 1755,
      height_mm: 1515,
      wheelbase_mm: 2460,
      track_width_mm: 1510,
      ground_clearance_mm: 155,
      roof_height_mm: 1515,
      front_fascia_style: 'urban_c_bracket',
      wheel_spoke_style: 'urban_spiral_4',
      paint_finish_preset: 'satin_graphite_matte',
      aero_package: 'urban_hatch_spoiler',
    },
    architecture: {
      body_archetype: 'hatchback',
      wheelbase_mm: 2460,
      track_width_mm: 1510,
      ground_clearance_mm: 155,
      roof_height_mm: 1515,
      front_fascia_style: 'urban_c_bracket',
      wheel_spoke_style: 'urban_spiral_4',
      paint_finish_preset: 'satin_graphite_matte',
      aero_package: 'urban_hatch_spoiler',
    },
  },
  {
    id: 'fastback_sedan',
    label: 'Fastback Sedan',
    shortLabel: 'Sedan',
    proportions: {
      body_style: 'midsize_suv',
      body_archetype: 'fastback_sedan',
      length_mm: 4680,
      width_mm: 1855,
      height_mm: 1415,
      wheelbase_mm: 2820,
      track_width_mm: 1560,
      ground_clearance_mm: 138,
      roof_height_mm: 1415,
      front_fascia_style: 'aero_splitter_sedan',
      wheel_spoke_style: 'flush_aero_disc',
      paint_finish_preset: 'obsidian_clearcoat',
      aero_package: 'active_diffuser_splitter',
    },
    architecture: {
      body_archetype: 'fastback_sedan',
      wheelbase_mm: 2820,
      track_width_mm: 1560,
      ground_clearance_mm: 138,
      roof_height_mm: 1415,
      front_fascia_style: 'aero_splitter_sedan',
      wheel_spoke_style: 'flush_aero_disc',
      paint_finish_preset: 'obsidian_clearcoat',
      aero_package: 'active_diffuser_splitter',
    },
  },
  {
    id: 'micro_ev',
    label: 'Micro EV',
    shortLabel: 'Micro',
    proportions: {
      body_style: 'micro_suv',
      body_archetype: 'micro_ev',
      length_mm: 3320,
      width_mm: 1610,
      height_mm: 1625,
      wheelbase_mm: 2220,
      track_width_mm: 1410,
      ground_clearance_mm: 175,
      roof_height_mm: 1625,
      front_fascia_style: 'pixel_bar_city',
      wheel_spoke_style: 'compact_steel_cap',
      paint_finish_preset: 'arctic_titanium_pearl',
      aero_package: 'city_flush_aero',
    },
    architecture: {
      body_archetype: 'micro_ev',
      wheelbase_mm: 2220,
      track_width_mm: 1410,
      ground_clearance_mm: 175,
      roof_height_mm: 1625,
      front_fascia_style: 'pixel_bar_city',
      wheel_spoke_style: 'compact_steel_cap',
      paint_finish_preset: 'arctic_titanium_pearl',
      aero_package: 'city_flush_aero',
    },
  },
  {
    id: 'pickup_utility',
    label: 'Pickup Utility',
    shortLabel: 'Pickup',
    proportions: {
      body_style: 'midsize_suv',
      body_archetype: 'pickup_utility',
      length_mm: 4960,
      width_mm: 1905,
      height_mm: 1790,
      wheelbase_mm: 3040,
      track_width_mm: 1640,
      ground_clearance_mm: 225,
      roof_height_mm: 1790,
      front_fascia_style: 'skid_grille_utility',
      wheel_spoke_style: 'rugged_6spoke',
      paint_finish_preset: 'desert_bronze_metallic',
      aero_package: 'heavy_skid_utility',
    },
    architecture: {
      body_archetype: 'pickup_utility',
      wheelbase_mm: 3040,
      track_width_mm: 1640,
      ground_clearance_mm: 225,
      roof_height_mm: 1790,
      front_fascia_style: 'skid_grille_utility',
      wheel_spoke_style: 'rugged_6spoke',
      paint_finish_preset: 'desert_bronze_metallic',
      aero_package: 'heavy_skid_utility',
    },
  },
]

export const ARCHETYPE_DEFAULT_PROPORTIONS: Record<VehicleArchetypeId, VehicleProportions> = {
  compact_suv: ARCHETYPE_OPTIONS[0].proportions,
  coupe_suv: ARCHETYPE_OPTIONS[1].proportions,
  hatchback: ARCHETYPE_OPTIONS[2].proportions,
  fastback_sedan: ARCHETYPE_OPTIONS[3].proportions,
  micro_ev: ARCHETYPE_OPTIONS[4].proportions,
  pickup_utility: ARCHETYPE_OPTIONS[5].proportions,
}

export const ARCHETYPE_DEFAULT_ARCHITECTURES: Record<
  VehicleArchetypeId,
  VehicleVisualArchitecture
> = {
  compact_suv: ARCHETYPE_OPTIONS[0].architecture,
  coupe_suv: ARCHETYPE_OPTIONS[1].architecture,
  hatchback: ARCHETYPE_OPTIONS[2].architecture,
  fastback_sedan: ARCHETYPE_OPTIONS[3].architecture,
  micro_ev: ARCHETYPE_OPTIONS[4].architecture,
  pickup_utility: ARCHETYPE_OPTIONS[5].architecture,
}

export function resolveArchetypeForBodyStyle(style: BodyStyle): VehicleArchetypeId {
  if (style === 'micro_suv') return 'micro_ev'
  if (style === 'midsize_suv') return 'coupe_suv'
  return 'compact_suv'
}

export function resolveVisualArchitectureFromProportions(
  proportions: VehicleProportions,
): VehicleVisualArchitecture {
  const archetype =
    proportions.body_archetype ?? resolveArchetypeForBodyStyle(proportions.body_style)
  const defaults = ARCHETYPE_DEFAULT_ARCHITECTURES[archetype]
  return {
    body_archetype: archetype,
    wheelbase_mm: proportions.wheelbase_mm,
    track_width_mm: proportions.track_width_mm ?? defaults.track_width_mm,
    ground_clearance_mm: proportions.ground_clearance_mm,
    roof_height_mm: proportions.roof_height_mm ?? proportions.height_mm,
    front_fascia_style: proportions.front_fascia_style ?? defaults.front_fascia_style,
    wheel_spoke_style: proportions.wheel_spoke_style ?? defaults.wheel_spoke_style,
    paint_finish_preset: proportions.paint_finish_preset ?? defaults.paint_finish_preset,
    aero_package: proportions.aero_package ?? defaults.aero_package,
  }
}

export type ProportionAnchorMode =
  | 'shell_lower'
  | 'shell_upper'
  | 'cage'
  | 'corner_wheel'
  | 'corner_strut'
  | 'front_axle'
  | 'front_overhang'
  | 'rear_axle'
  | 'floor_pack'
  | 'bulkhead'
  | 'roof_mount'
  | 'sub_local'

export interface PartMovableEntry {
  obj: THREE.Object3D
  baseAssembledPosition: THREE.Vector3
  baseExplodedPosition: THREE.Vector3
  assembledPosition: THREE.Vector3
  explodedPosition: THREE.Vector3
  anchorMode: ProportionAnchorMode
  signX?: number
  signZ?: number
}

export interface PartVisualBinding {
  id: DesignPartId
  name: string
  category: DesignCategoryId
  isLegacyPart: boolean
  anchorLocal: THREE.Vector3
  pickMeshes: THREE.Mesh[]
  edges: THREE.LineSegments[]
  solidMaterials: THREE.MeshStandardMaterial[]
  movableEntries: PartMovableEntry[]
}

export type DrivetrainLayout = 'fwd' | 'rwd' | 'awd'

export interface EduSpinBinding {
  obj: THREE.Object3D
  ratio: number
  spinDir?: 1 | -1
  spinSource?: 'wheel' | 'motor'
}

export interface ChassisCornerKinematics {
  signX: number
  side: number
  baseArmSpan: number
  baseUpperSpan: number
  baseCoiloverLen: number
  baseTieRodSpan: number
  armPivotGroup: THREE.Group
  upperArmPivotGroup: THREE.Group | null
  coiloverGroup: THREE.Group
  tieRodPivotGroup: THREE.Group | null
}

export interface HalfShaftKinematics {
  isFront: boolean
  side: number
  baseSpanZ: number
  pivotGroup: THREE.Group
}

export interface ChassisKinematicsHooks {
  frontSubframe: THREE.Group | null
  rearSubframe: THREE.Group | null
  swayBarFront: THREE.Group | null
  swayBarRear: THREE.Group | null
  steeringRackGroup: THREE.Group | null
  steeringRackBody: THREE.Group | null
  corners: ChassisCornerKinematics[]
  halfShafts: HalfShaftKinematics[]
}

export interface SpecVisualHooks {
  bmsLedMat: THREE.MeshStandardMaterial
  ccs2LedMat: THREE.MeshStandardMaterial
  brakeRotorMat: THREE.MeshStandardMaterial
  brakeCaliperMat: THREE.MeshStandardMaterial
  coolingLiquidObjects: THREE.Object3D[]
  rearCoolingLoopObjects: THREE.Object3D[]
  coolingBodyMat: THREE.MeshStandardMaterial
  coolantFlowMaterials: THREE.ShaderMaterial[]
  radiatorFanRotors: THREE.Group[]
  strutSpringMat: THREE.MeshStandardMaterial
  strutDynamicGroups: Array<{ group: THREE.Group; baseY: number }>
  tireMat: THREE.MeshStandardMaterial
  alloyMat: THREE.MeshStandardMaterial
  wheelAccentMat: THREE.MeshStandardMaterial
  inverterBodyMat: THREE.MeshStandardMaterial
  batteryRailMat: THREE.MeshStandardMaterial
  chargeStationGroup: THREE.Group
  chargeGunGroup: THREE.Group
  chargingFlowMaterials: THREE.ShaderMaterial[]
  stationStatusLedMat: THREE.MeshStandardMaterial
  ccs2InternalFlowMesh: THREE.Mesh
  drivetrainLayout: DrivetrainLayout
  frontEduGroup: THREE.Group
  rearEduGroup: THREE.Group
  frontGearboxGroup: THREE.Group
  rearGearboxGroup: THREE.Group
  eduSpinBindings: EduSpinBinding[]
  chassisKinematics: ChassisKinematicsHooks
}

export interface ShellBuildResult {
  archetype: VehicleArchetypeId
  frontFasciaStyle: FrontFasciaStyle
  paintFinishPreset: PaintFinishPreset
  aeroPackage: AeroPackage
  refProportions: VehicleProportions
  groups: THREE.Group[]
  materials: THREE.MeshStandardMaterial[]
  edges: THREE.LineSegments[]
  movableEntries: PartMovableEntry[]
}

export interface VehicleRig {
  root: THREE.Group
  archetype: VehicleArchetypeId
  frontFasciaStyle: FrontFasciaStyle
  wheelSpokeStyle: WheelSpokeStyle
  paintFinishPreset: PaintFinishPreset
  aeroPackage: AeroPackage
  shellRefProportions: VehicleProportions
  moduleMeshes: THREE.Mesh[]
  moduleMaterials: THREE.ShaderMaterial[]
  moduleHighlightEdges: THREE.LineSegments[]
  wheelSpinGroups: THREE.Group[]
  shellGroups: THREE.Group[]
  shellMaterials: THREE.MeshStandardMaterial[]
  shellEdges: THREE.LineSegments[]
  shellMovableEntries: PartMovableEntry[]
  energyFlowMaterials: THREE.ShaderMaterial[]
  parts: Record<DesignPartId, PartVisualBinding>
  pickableMeshes: THREE.Mesh[]
  specHooks: SpecVisualHooks
}

export interface ProportionTransform {
  lengthScale: number
  widthScale: number
  cabinHeightScale: number
  cabinOffsetX: number
  axleDeltaX: number
  overhangDeltaX: number
  rideHeightDelta: number
  trackDeltaZ: number
  packScaleX: number
  bodyStyle: BodyStyle
  rawLengthMm: number
  rawWidthMm: number
  rawHeightMm: number
  rawClearanceMm: number
  rawTrackWidthMm: number
}
