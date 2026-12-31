import type * as THREE from 'three'
import type {
  BodyStyle,
  DesignCategoryId,
  DesignPartId,
  VehicleProportions,
} from '../../types/telemetry'

export const WHEEL_RADIUS_M = 0.345
export const NUM_BATTERY_MODULES = 16
export const BASE_AXLE_HALF_X = 1.29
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
}

export const ARCHETYPE_OPTIONS: readonly ArchetypeMeta[] = [
  {
    id: 'compact_suv',
    label: 'Compact SUV',
    shortLabel: 'SUV',
    proportions: {
      body_style: 'compact_suv',
      length_mm: 4080,
      width_mm: 1811,
      height_mm: 1616,
      wheelbase_mm: 2580,
      ground_clearance_mm: 190,
    },
  },
  {
    id: 'coupe_suv',
    label: 'Coupé SUV',
    shortLabel: 'Coupé',
    proportions: {
      body_style: 'midsize_suv',
      length_mm: 4420,
      width_mm: 1860,
      height_mm: 1565,
      wheelbase_mm: 2720,
      ground_clearance_mm: 180,
    },
  },
  {
    id: 'hatchback',
    label: 'Hatchback',
    shortLabel: 'Hatch',
    proportions: {
      body_style: 'compact_suv',
      length_mm: 3820,
      width_mm: 1755,
      height_mm: 1515,
      wheelbase_mm: 2460,
      ground_clearance_mm: 155,
    },
  },
  {
    id: 'fastback_sedan',
    label: 'Fastback Sedan',
    shortLabel: 'Sedan',
    proportions: {
      body_style: 'midsize_suv',
      length_mm: 4680,
      width_mm: 1855,
      height_mm: 1415,
      wheelbase_mm: 2820,
      ground_clearance_mm: 138,
    },
  },
  {
    id: 'micro_ev',
    label: 'Micro EV',
    shortLabel: 'Micro',
    proportions: {
      body_style: 'micro_suv',
      length_mm: 3320,
      width_mm: 1610,
      height_mm: 1625,
      wheelbase_mm: 2220,
      ground_clearance_mm: 175,
    },
  },
  {
    id: 'pickup_utility',
    label: 'Pickup Utility',
    shortLabel: 'Pickup',
    proportions: {
      body_style: 'midsize_suv',
      length_mm: 4960,
      width_mm: 1905,
      height_mm: 1790,
      wheelbase_mm: 3040,
      ground_clearance_mm: 225,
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

export function resolveArchetypeForBodyStyle(style: BodyStyle): VehicleArchetypeId {
  if (style === 'micro_suv') return 'micro_ev'
  if (style === 'midsize_suv') return 'coupe_suv'
  return 'compact_suv'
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

export interface SpecVisualHooks {
  bmsLedMat: THREE.MeshStandardMaterial
  ccs2LedMat: THREE.MeshStandardMaterial
  brakeRotorMat: THREE.MeshStandardMaterial
  brakeCaliperMat: THREE.MeshStandardMaterial
  coolingLiquidObjects: THREE.Object3D[]
  coolingBodyMat: THREE.MeshStandardMaterial
  coolantFlowMaterials: THREE.ShaderMaterial[]
  radiatorFanRotors: THREE.Group[]
  strutSpringMat: THREE.MeshStandardMaterial
  strutDynamicGroups: Array<{ group: THREE.Group; baseY: number }>
  tireMat: THREE.MeshStandardMaterial
  alloyMat: THREE.MeshStandardMaterial
  inverterBodyMat: THREE.MeshStandardMaterial
  batteryRailMat: THREE.MeshStandardMaterial
  chargeStationGroup: THREE.Group
  chargeGunGroup: THREE.Group
  chargingFlowMaterials: THREE.ShaderMaterial[]
  stationStatusLedMat: THREE.MeshStandardMaterial
  ccs2InternalFlowMesh: THREE.Mesh
}

export interface ShellBuildResult {
  archetype: VehicleArchetypeId
  refProportions: VehicleProportions
  groups: THREE.Group[]
  materials: THREE.MeshStandardMaterial[]
  edges: THREE.LineSegments[]
  movableEntries: PartMovableEntry[]
}

export interface VehicleRig {
  root: THREE.Group
  archetype: VehicleArchetypeId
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
}
