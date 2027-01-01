import * as THREE from 'three'
import type {
  BenchBoxDimensionsMm,
  DesignPartId,
  PartBenchSceneInfo,
  PartStatus,
} from '../types/telemetry'
import { applySubtleThermalHeatmapTint } from './thermalShader'
import { WHEEL_RADIUS_M, type VehicleRig } from './vehicle/types'

export type BenchCameraPreset = 'iso' | 'front' | 'side' | 'top' | 'underbody'
export type SectionAxis = 'x' | 'y' | 'z'

export interface TeardownRegistryEntry {
  id: string
  label: string
  kind: 'assembly' | 'subpart'
  parentPartId: DesignPartId
  subsystem: string
  subPartIds?: readonly string[]
  defaultPreset: BenchCameraPreset
}

export const TEARDOWN_PART_REGISTRY: readonly TeardownRegistryEntry[] = [
  // Full Subsystems
  { id: 'battery_pack', label: 'HV Skateboard Battery Pack', kind: 'assembly', parentPartId: 'battery_pack', subsystem: 'Battery & HV Pack', defaultPreset: 'iso' },
  { id: 'bms_controller', label: 'BMS Controller & Slave CSCs', kind: 'assembly', parentPartId: 'bms_controller', subsystem: 'Battery & HV Pack', defaultPreset: 'iso' },
  { id: 'battery_thermal_plate', label: 'Serpentine Liquid Cold Plate', kind: 'assembly', parentPartId: 'battery_thermal_plate', subsystem: 'Thermal Management', defaultPreset: 'top' },
  { id: 'traction_inverter', label: 'SiC Traction Inverter', kind: 'assembly', parentPartId: 'traction_inverter', subsystem: 'Power Electronics', defaultPreset: 'iso' },
  { id: 'obc_charger', label: 'On-Board Charger (OBC)', kind: 'assembly', parentPartId: 'obc_charger', subsystem: 'Power Electronics', defaultPreset: 'iso' },
  { id: 'dcdc_converter', label: 'HV-to-12V DC-DC Converter', kind: 'assembly', parentPartId: 'dcdc_converter', subsystem: 'Power Electronics', defaultPreset: 'iso' },
  { id: 'hv_pdu_junction', label: 'HV PDU Contactor Box', kind: 'assembly', parentPartId: 'hv_pdu_junction', subsystem: 'Power Electronics', defaultPreset: 'iso' },
  { id: 'hv_busbar_harness', label: 'Shielded Orange HV Harness', kind: 'assembly', parentPartId: 'hv_busbar_harness', subsystem: 'Power Electronics', defaultPreset: 'iso' },
  { id: 'pmsm_motor', label: 'PMSM Traction Motor & EDU', kind: 'assembly', parentPartId: 'pmsm_motor', subsystem: 'Electric Drive Unit (EDU)', defaultPreset: 'iso' },
  { id: 'reduction_gearbox', label: 'Reduction Gearbox & Half-Shafts', kind: 'assembly', parentPartId: 'reduction_gearbox', subsystem: 'Electric Drive Unit (EDU)', defaultPreset: 'iso' },
  { id: 'cooling_loop', label: 'Thermal Cooling Loop & Chiller', kind: 'assembly', parentPartId: 'cooling_loop', subsystem: 'Thermal Management', defaultPreset: 'iso' },
  { id: 'hvac_heat_pump', label: 'HVAC Heat Pump & Octovalve', kind: 'assembly', parentPartId: 'hvac_heat_pump', subsystem: 'Thermal Management', defaultPreset: 'iso' },
  { id: 'radiator_fan_module', label: 'Condenser & Dual Cooling Fans', kind: 'assembly', parentPartId: 'radiator_fan_module', subsystem: 'Thermal Management', defaultPreset: 'front' },
  { id: 'suspension_struts', label: 'Double-Wishbone & Coilover Suspension', kind: 'assembly', parentPartId: 'suspension_struts', subsystem: 'Chassis/Suspension/Brakes', defaultPreset: 'iso' },
  { id: 'eps_steering_rack', label: 'EPS Steering Rack & Column', kind: 'assembly', parentPartId: 'eps_steering_rack', subsystem: 'Body/Aero/ADAS', defaultPreset: 'top' },
  { id: 'brake_system', label: 'Disc Brake Corner & Knuckle', kind: 'assembly', parentPartId: 'brake_system', subsystem: 'Chassis/Suspension/Brakes', defaultPreset: 'side' },
  { id: 'tyres_hubs', label: 'EV Wheel & Tire Assembly', kind: 'assembly', parentPartId: 'tyres_hubs', subsystem: 'Chassis/Suspension/Brakes', defaultPreset: 'side' },
  { id: 'body_safety_cage', label: 'Safety Cage & Subframes', kind: 'assembly', parentPartId: 'body_safety_cage', subsystem: 'Body/Aero/ADAS', defaultPreset: 'iso' },

  // Granular Standalone Sub-Parts
  { id: 'cell_module', label: 'Cell Module Array', kind: 'subpart', parentPartId: 'battery_pack', subsystem: 'Battery & HV Pack', subPartIds: ['battery_cell_modules'], defaultPreset: 'iso' },
  { id: 'bms_master_slave', label: 'BMS Master PCB', kind: 'subpart', parentPartId: 'bms_controller', subsystem: 'Battery & HV Pack', subPartIds: ['bms_master_pcb', 'bms_master_enclosure', 'bms_shield_cover'], defaultPreset: 'iso' },
  { id: 'hv_contactor_box', label: 'HV Contactor Box & Pyrofuse', kind: 'subpart', parentPartId: 'battery_pack', subsystem: 'Battery & HV Pack', subPartIds: ['battery_hv_junction_pyrofuse'], defaultPreset: 'iso' },
  { id: 'serpentine_cold_plate', label: 'Serpentine Cold Plate & Ports', kind: 'subpart', parentPartId: 'battery_thermal_plate', subsystem: 'Thermal Management', subPartIds: ['cold_plate_serpentine', 'cold_plate_base', 'cold_plate_ports'], defaultPreset: 'top' },
  { id: 'sic_inverter_stack', label: 'SiC Power Module Stack', kind: 'subpart', parentPartId: 'traction_inverter', subsystem: 'Power Electronics', subPartIds: ['inverter_sic_power_stack'], defaultPreset: 'iso' },
  { id: 'dc_link_capacitor', label: 'DC-Link Film Capacitor Brick', kind: 'subpart', parentPartId: 'traction_inverter', subsystem: 'Power Electronics', subPartIds: ['inverter_dc_link_cap'], defaultPreset: 'iso' },
  { id: 'obc_unit', label: 'OBC Magnetics & Core', kind: 'subpart', parentPartId: 'obc_charger', subsystem: 'Power Electronics', subPartIds: ['obc_cast_housing', 'obc_pfc_magnetics', 'obc_finned_cover'], defaultPreset: 'iso' },
  { id: 'pmsm_stator_rotor', label: 'PMSM Stator Core & Rotor', kind: 'subpart', parentPartId: 'pmsm_motor', subsystem: 'Electric Drive Unit (EDU)', subPartIds: ['front_pmsm_stator_windings', 'front_pmsm_rotor_shaft', 'rear_pmsm_stator_windings', 'rear_pmsm_rotor_shaft'], defaultPreset: 'iso' },
  { id: 'reduction_gearbox_core', label: 'Helical Reduction Gearset', kind: 'subpart', parentPartId: 'reduction_gearbox', subsystem: 'Electric Drive Unit (EDU)', subPartIds: ['front_helical_gearset', 'front_gearbox_casing', 'rear_helical_gearset', 'rear_gearbox_casing'], defaultPreset: 'iso' },
  { id: 'differential_half_shafts', label: 'Differential & CV Half-Shafts', kind: 'subpart', parentPartId: 'reduction_gearbox', subsystem: 'Electric Drive Unit (EDU)', subPartIds: ['front_differential_housing', 'front_forged_half_shafts', 'front_cv_boots', 'rear_differential_housing', 'rear_forged_half_shafts', 'rear_cv_boots'], defaultPreset: 'top' },
  { id: 'octovalve_manifold', label: 'Octovalve Distribution Manifold', kind: 'subpart', parentPartId: 'hvac_heat_pump', subsystem: 'Thermal Management', subPartIds: ['octovalve_manifold'], defaultPreset: 'iso' },
  { id: 'electric_coolant_pump', label: 'Electric Coolant Pump', kind: 'subpart', parentPartId: 'cooling_loop', subsystem: 'Thermal Management', subPartIds: ['electric_coolant_pump'], defaultPreset: 'iso' },
  { id: 'dual_fan_radiator', label: 'Dual-Fan Radiator & Condenser', kind: 'subpart', parentPartId: 'radiator_fan_module', subsystem: 'Thermal Management', subPartIds: ['dual_electric_fans', 'ac_condenser_core'], defaultPreset: 'front' },
  { id: 'macpherson_strut', label: 'Helical Coilover & Damper Strut', kind: 'subpart', parentPartId: 'suspension_struts', subsystem: 'Chassis/Suspension/Brakes', subPartIds: ['fl_rh_helical_coil_spring', 'fl_rh_damper_tube'], defaultPreset: 'front' },
  { id: 'control_arm_knuckle', label: 'Control Arms & Knuckle', kind: 'subpart', parentPartId: 'suspension_struts', subsystem: 'Chassis/Suspension/Brakes', subPartIds: ['fl_rh_lower_control_arm', 'fl_rh_upper_control_arm', 'fl_rh_wheel_knuckle'], defaultPreset: 'iso' },
  { id: 'steering_rack', label: 'EPS Steering Rack & Tie-Rods', kind: 'subpart', parentPartId: 'eps_steering_rack', subsystem: 'Body/Aero/ADAS', subPartIds: ['eps_rack_housing', 'eps_corrugated_boots', 'eps_tie_rod_ends'], defaultPreset: 'top' },
  { id: 'vented_brake_rotor', label: 'Vented Cross-Drilled Brake Rotor', kind: 'subpart', parentPartId: 'brake_system', subsystem: 'Chassis/Suspension/Brakes', subPartIds: ['fl_rh_vented_brake_rotor', 'fl_rh_hub_bearing_studs'], defaultPreset: 'side' },
  { id: 'multi_piston_caliper', label: 'Multi-Piston Fixed Caliper', kind: 'subpart', parentPartId: 'brake_system', subsystem: 'Chassis/Suspension/Brakes', subPartIds: ['fl_rh_fixed_caliper'], defaultPreset: 'iso' },
]

export interface SectionPlaneBounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
}

export interface BenchFramingPose {
  position: THREE.Vector3
  target: THREE.Vector3
  minDistance: number
  maxDistance: number
  orthoHalfHeight: number
}

export interface BenchEnterResult {
  info: PartBenchSceneInfo
  framing: BenchFramingPose
}

export interface BenchSubPartHit {
  subPartId: string
  subPartName: string
  hitPoint: THREE.Vector3
}

export interface BenchTelemetryInput {
  dt: number
  simTimeS: number
  speedMps: number
  motorRpm: number
  pumpDutyPct: number
  flowPhase: number
  flowIntensity: number
  isRegen: boolean
  coolantPhase: number
  coolantIntensity: number
  thermalOverlayEnabled: boolean
  displayMode: 'thermal' | 'health'
  faultIntensity: number
  moduleTempsC: Float32Array
  brakeTempC: number
  motorTempC: number
  gearboxTempC: number
  partStatuses: Partial<Record<DesignPartId, PartStatus>>
}

type ThermalRole = 'brake_rotor' | 'brake_caliper' | 'edu_housing' | 'edu_stator' | 'gearbox'
type ShaderKind = 'thermal_module' | 'energy_flow' | 'coolant_flow'

interface ClonedMeshRecord {
  mesh: THREE.Mesh
  subPartId: string
  subPartName: string
  subComponentName: string
  clonedMat: THREE.Material | null
  baseColorHex: number
  baseEmissiveHex: number
  baseEmissiveIntensity: number
  baseTransparent: boolean
  baseOpacity: number
  baseDepthWrite: boolean
  shaderKind: ShaderKind | null
  moduleId: number | null
  thermalRole: ThermalRole | null
}

interface ClonedEdgeRecord {
  line: THREE.LineSegments
  subPartId: string
  subComponentName: string
  baseColorHex: number
  baseOpacity: number
}

interface ExplodeNodeRecord {
  obj: THREE.Object3D
  assembledPos: THREE.Vector3
  explodedPos: THREE.Vector3
}

interface SpinNodeRecord {
  obj: THREE.Object3D
  axis: 'x' | 'y' | 'z'
  ratio: number
  spinDir: number
  spinSource: 'wheel' | 'motor' | 'fan'
}

interface DimensionBadgeEntry {
  sprite: THREE.Sprite
  aspect: number
}

const PRESET_VIEW_DIRS: Record<BenchCameraPreset, THREE.Vector3> = {
  iso: new THREE.Vector3(0.76, 0.52, 0.78).normalize(),
  front: new THREE.Vector3(1.0, 0.06, 0.0).normalize(),
  side: new THREE.Vector3(0.0, 0.08, 1.0).normalize(),
  top: new THREE.Vector3(0.0005, 1.0, 0.0005).normalize(),
  underbody: new THREE.Vector3(0.45, -0.78, 0.65).normalize(),
}

const SINGLE_SPECIMEN_MULTI_CORNER_PARTS = new Set<DesignPartId>([
  'pmsm_motor',
  'reduction_gearbox',
  'brake_system',
  'tyres_hubs',
  'suspension_struts',
])

const HEALTH_COLORS_HEX: Record<PartStatus, number> = {
  NOMINAL: 0x3b82f6,
  ELEVATED: 0xd97706,
  DEGRADED: 0xea580c,
  CRITICAL: 0xdc2626,
}

const STOP_WORDS = new Set([
  'and',
  'the',
  'for',
  'with',
  'unit',
  'high',
  'low',
  'pack',
  'all',
  'system',
  'module',
  'stage',
  'assembly',
  'main',
  'front',
  'rear',
])

const SUB_COMPONENT_KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  cell_module_array: ['cell module', 'prismatic', 'cylindrical'],
  hv_pack_busbar_stack: ['busbar', 'interconnect'],
  bdu_pyro_shunt: ['pyro', 'pyrofuse', 'shunt', 'contactor', 'msd', 'disconnect'],
  pack_structural_tray: ['crash-frame', 'structural tray', 'tray', 'flange'],
  vent_breather_valve: ['top cover', 'cover plate', 'bolted'],
  flat_wire_stator: ['stator', 'hairpin', 'end-windings'],
  hairpin_stator: ['stator', 'hairpin', 'end-windings'],
  ipm_rotor: ['rotor', 'splined', 'shaft'],
  ipm_magnet_rotor: ['rotor', 'splined', 'shaft'],
  rotor_bearings: ['motor casing', 'end bell'],
  hybrid_shaft_bearings: ['motor casing', 'end bell'],
  rotor_resolver: ['subframe mount', 'bushing', 'resolver'],
  resolver_angle_sensor: ['rotor', 'shaft'],
  input_pinion: ['helical', 'gearset'],
  input_pinion_shaft: ['helical', 'gearset'],
  bull_gearset: ['helical', 'gearset'],
  intermediate_gear_pair: ['helical', 'gearset'],
  diff_carrier: ['differential', 'carrier', 'cage'],
  open_bevel_differential: ['differential', 'carrier', 'cage'],
  park_pawl_seals: ['gearbox casing', 'half-shaft', 'boot'],
  park_pawl_lubrication: ['gearbox casing', 'half-shaft', 'boot'],
  igbt_bridge: ['igbt', 'sic', 'power module'],
  six_pack_power_stage: ['igbt', 'sic', 'power module'],
  dc_link_caps: ['dc-link', 'capacitor'],
  dc_link_film_cap: ['dc-link', 'capacitor'],
  gate_driver_pcb: ['gate driver', 'control pcb'],
  isolated_gate_drivers: ['gate driver', 'control pcb'],
  hall_current_sensors: ['service cover', 'finned'],
  phase_current_sensors: ['service cover', 'finned'],
  centrifugal_pumps: ['coolant pump', 'volute'],
  mixing_valve: ['hose', 'manifold', 'octovalve', 'branch loop'],
  brazed_chiller: ['chiller', 'heat exchanger'],
  expansion_reservoir: ['reservoir', 'expansion'],
  scroll_compressor: ['scroll compressor'],
  ptc_heater_core: ['octovalve', 'manifold', 'heat pump', 'airbox'],
  exv_manifold: ['octovalve', 'manifold', 'heat pump'],
  cabin_blower: ['cooling fan', 'heat pump'],
  lt_radiator: ['radiator', 'louver'],
  ac_condenser: ['condenser', 'core', 'fin array'],
  pwm_puller_fan: ['fan shroud', 'curved blades', 'cooling fan'],
  aero_shutters: ['condenser', 'shroud'],
  brake_discs: ['brake rotor', 'cross-drilled', 'vented'],
  calipers_pads: ['caliper', 'pads', 'bleeder'],
  epb_actuators: ['caliper', 'knuckle'],
  hydraulic_hoses: ['knuckle', 'upright'],
  strut_cartridges: ['damper', 'strut'],
  helical_springs: ['coilover', 'helical', 'spring'],
  control_arms: ['wishbone', 'a-arm', 'control arm', 'camber'],
  sway_bar: ['sway bar', 'end links'],
  ev_tyre: ['tire', 'tyre', 'wheel', 'alloy', 'lug'],
  alloy_wheel: ['tire', 'tyre', 'wheel', 'alloy', 'lug'],
  wheel_bearing: ['hub bearing', 'lug studs', 'knuckle'],
  uhss_rocker_sills: ['safety cage', 'monocoque', 'boron'],
  front_crash_rails: ['crash beam', 'crush-can', 'front aluminum subframe'],
  pack_crossmembers: ['subframe', 'safety cage'],
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function extractTokens(text: string): string[] {
  return normalizeText(text)
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok))
}

function matchesSubComponentQuery(
  meshSubName: string,
  meshSubPartId: string,
  query: string,
): boolean {
  if ((!meshSubName && !meshSubPartId) || !query) return false
  if (meshSubPartId && query === meshSubPartId) return true
  const [rawId, rawLabel] = query.includes(':::') ? query.split(':::', 2) : [query, query]
  if (meshSubPartId && rawId === meshSubPartId) return true

  const normMesh = normalizeText(meshSubName)
  const normQueryLabel = normalizeText(rawLabel)
  if (!normMesh || !normQueryLabel) return false
  if (normMesh === normQueryLabel) return true

  const mappedHints = SUB_COMPONENT_KEYWORDS[rawId]
  if (mappedHints) {
    for (const hint of mappedHints) {
      if (normMesh.includes(hint)) return true
    }
  }

  for (const [key, hints] of Object.entries(SUB_COMPONENT_KEYWORDS)) {
    const keyTokens = key.split('_')
    if (keyTokens.some((kt) => kt.length >= 4 && normQueryLabel.includes(kt))) {
      if (hints.some((h) => normMesh.includes(h))) return true
    }
  }

  const qTokens = extractTokens(normQueryLabel)
  if (qTokens.length === 0) return false
  const mTokens = new Set(extractTokens(normMesh))
  let overlap = 0
  for (const tok of qTokens) {
    if (mTokens.has(tok) || normMesh.includes(tok)) {
      overlap += 1
    }
  }
  return overlap >= 1
}

function createBenchContactTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124)
    grad.addColorStop(0.0, 'rgba(2, 4, 8, 0.72)')
    grad.addColorStop(0.55, 'rgba(3, 5, 10, 0.34)')
    grad.addColorStop(1.0, 'rgba(3, 5, 10, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 256, 256)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function createDimensionBadgeSprite(
  label: string,
  accentHex: string,
  ownedTextures: Set<THREE.Texture>,
  ownedMaterials: Set<THREE.Material>,
): DimensionBadgeEntry {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 72
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'rgba(20, 23, 28, 0.96)'
    ctx.fillRect(2, 4, canvas.width - 4, canvas.height - 8)
    ctx.strokeStyle = accentHex
    ctx.lineWidth = 2
    ctx.strokeRect(2, 4, canvas.width - 4, canvas.height - 8)

    ctx.fillStyle = accentHex
    ctx.fillRect(2, 4, 8, canvas.height - 8)

    ctx.fillStyle = '#E6EDF3'
    ctx.font = '600 28px "JetBrains Mono", "Consolas", monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, canvas.width / 2 + 4, canvas.height / 2 + 1)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  ownedTextures.add(texture)

  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  ownedMaterials.add(mat)

  const sprite = new THREE.Sprite(mat)
  sprite.renderOrder = 25
  const aspect = canvas.width / canvas.height
  return { sprite, aspect }
}

/**
 * Isolated CAD macro metrology & teardown bench for inspecting full subsystems
 * and standalone sub-parts. Supports continuous explode separation, axial cutaway
 * clipping, raycast hover + click-to-isolate, calibrated engineering floor grid,
 * CAD camera presets, and leak-free GPU resource disposal.
 */
export class PartInspectionBench {
  readonly group = new THREE.Group()

  private readonly turntableGroup = new THREE.Group()
  private readonly partHolderGroup = new THREE.Group()
  private readonly cadOverlayGroup = new THREE.Group()
  private readonly raycaster = new THREE.Raycaster()
  private readonly localSectionPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 10)

  private activePartId: DesignPartId | null = null
  private activeSubPartTargetId: string | null = null
  private boxCenter = new THREE.Vector3(0, 0.25, 0)
  private boxSize = new THREE.Vector3(1, 0.4, 1)
  private baseHolderPos = new THREE.Vector3()
  private maxExplodeDropY = 0.0
  private assembledBounds = new THREE.Box3()
  private explodedBounds = new THREE.Box3()

  private liveDimensionsMm: BenchBoxDimensionsMm = {
    lengthMm: 0,
    widthMm: 0,
    heightMm: 0,
  }
  private subComponentNames3D: string[] = []

  private clonedMeshes: ClonedMeshRecord[] = []
  private pickableMeshes: THREE.Mesh[] = []
  private clonedEdges: ClonedEdgeRecord[] = []
  private explodeRecords: ExplodeNodeRecord[] = []
  private spinRecords: SpinNodeRecord[] = []
  private badgeEntries: DimensionBadgeEntry[] = []

  private ownedGeometries = new Set<THREE.BufferGeometry>()
  private ownedMaterials = new Set<THREE.Material>()
  private ownedTextures = new Set<THREE.Texture>()

  private clipPlanes: THREE.Plane[] = []
  private highlightedQuery: string | null = null
  private hoveredSubPartId: string | null = null
  private isolatedSubPartId: string | null = null
  private isolateSoloVisibility = false

  private axialCutawayState = {
    enabled: false,
    axis: 'x' as SectionAxis,
    position: 0.5,
    flipped: false,
  }

  private targetInternalExplode = 0.0
  private displayedInternalExplode = 0.0

  constructor() {
    this.group.visible = false
    this.group.add(this.turntableGroup)
    this.group.add(this.partHolderGroup)
    this.group.add(this.cadOverlayGroup)
  }

  getRegistry(): readonly TeardownRegistryEntry[] {
    return TEARDOWN_PART_REGISTRY
  }

  isActive(): boolean {
    return this.activePartId !== null
  }

  getActivePartId(): DesignPartId | null {
    return this.activePartId
  }

  getActiveSubPartId(): string | null {
    return this.activeSubPartTargetId
  }

  getLiveDimensionsMm(): BenchBoxDimensionsMm {
    return this.liveDimensionsMm
  }

  getSubComponentNames3D(): string[] {
    return [...this.subComponentNames3D]
  }

  setInternalExplodeFactor(factor: number): void {
    this.targetInternalExplode = Math.min(Math.max(factor, 0.0), 1.0)
  }

  getInternalExplodeFactor(): number {
    return this.targetInternalExplode
  }

  getDisplayedExplodeFactor(): number {
    return this.displayedInternalExplode
  }

  setClippingPlanes(planes: THREE.Plane[]): void {
    this.clipPlanes = planes
    for (const rec of this.clonedMeshes) {
      if (rec.clonedMat) {
        rec.clonedMat.clippingPlanes = planes
        rec.clonedMat.clipShadows = true
      }
    }
    for (const edge of this.clonedEdges) {
      if (Array.isArray(edge.line.material)) {
        for (const m of edge.line.material) m.clippingPlanes = planes
      } else {
        edge.line.material.clippingPlanes = planes
      }
    }
  }

  setAxialCutaway(
    enabled: boolean,
    axis: SectionAxis = this.axialCutawayState.axis,
    positionNorm: number = this.axialCutawayState.position,
    flipped: boolean = this.axialCutawayState.flipped,
  ): THREE.Plane {
    const posClamped = Math.min(Math.max(positionNorm, 0.0), 1.0)
    this.axialCutawayState = { enabled, axis, position: posClamped, flipped }

    if (!enabled) {
      this.setClippingPlanes([])
      return this.localSectionPlane
    }

    const b = this.getSectionBounds()
    const sign = flipped ? 1 : -1
    if (axis === 'x') {
      const coord = THREE.MathUtils.lerp(b.minX, b.maxX, posClamped)
      this.localSectionPlane.set(new THREE.Vector3(sign, 0, 0), -sign * coord)
    } else if (axis === 'y') {
      const coord = THREE.MathUtils.lerp(b.minY, b.maxY, posClamped)
      this.localSectionPlane.set(new THREE.Vector3(0, sign, 0), -sign * coord)
    } else {
      const coord = THREE.MathUtils.lerp(b.minZ, b.maxZ, posClamped)
      this.localSectionPlane.set(new THREE.Vector3(0, 0, sign), -sign * coord)
    }
    this.setClippingPlanes([this.localSectionPlane])
    return this.localSectionPlane
  }

  getAxialCutawayState(): {
    enabled: boolean
    axis: SectionAxis
    position: number
    flipped: boolean
    plane: THREE.Plane
  } {
    return { ...this.axialCutawayState, plane: this.localSectionPlane }
  }

  getSectionBounds(): SectionPlaneBounds {
    const t = this.displayedInternalExplode
    const minX = THREE.MathUtils.lerp(this.assembledBounds.min.x, this.explodedBounds.min.x, t)
    const maxX = THREE.MathUtils.lerp(this.assembledBounds.max.x, this.explodedBounds.max.x, t)
    const minY = THREE.MathUtils.lerp(this.assembledBounds.min.y, this.explodedBounds.min.y, t)
    const maxY = THREE.MathUtils.lerp(this.assembledBounds.max.y, this.explodedBounds.max.y, t)
    const minZ = THREE.MathUtils.lerp(this.assembledBounds.min.z, this.explodedBounds.min.z, t)
    const maxZ = THREE.MathUtils.lerp(this.assembledBounds.max.z, this.explodedBounds.max.z, t)
    const spanMax = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.14)
    const pad = Math.max(spanMax * 0.04, 0.014)
    return {
      minX: minX - pad,
      maxX: maxX + pad,
      minY: Math.max(0.0, minY - pad),
      maxY: maxY + pad,
      minZ: minZ - pad,
      maxZ: maxZ + pad,
    }
  }

  private normalizeEntryToRigRoot(
    obj: THREE.Object3D,
    assembledPos: THREE.Vector3,
    rig: VehicleRig,
    invRigRoot: THREE.Matrix4,
  ): THREE.Object3D {
    const cloned = obj.clone(true)
    cloned.visible = true
    if (obj.parent === rig.root || obj.parent === null) {
      cloned.position.copy(assembledPos)
    } else {
      obj.parent.updateMatrixWorld(true)
      const parentRel = invRigRoot.clone().multiply(obj.parent.matrixWorld)
      const localMat = new THREE.Matrix4().compose(
        assembledPos,
        cloned.quaternion,
        cloned.scale,
      )
      parentRel.multiply(localMat)
      parentRel.decompose(cloned.position, cloned.quaternion, cloned.scale)
    }
    return cloned
  }

  private filterCloneToSubParts(rootObj: THREE.Object3D, subPartIds: Set<string>): boolean {
    let anyMatch = false
    const toRemove: THREE.Object3D[] = []

    const visit = (node: THREE.Object3D): boolean => {
      const nodeSubId = typeof node.userData.subPartId === 'string' ? node.userData.subPartId : ''
      if (subPartIds.has(nodeSubId)) {
        anyMatch = true
        return true
      }
      if (node.children.length === 0) {
        return false
      }
      let childKept = false
      for (const child of [...node.children]) {
        if (visit(child)) {
          childKept = true
        } else {
          toRemove.push(child)
        }
      }
      return childKept
    }

    visit(rootObj)
    for (const rem of toRemove) {
      rem.parent?.remove(rem)
    }
    return anyMatch
  }

  enterTarget(
    targetId: string,
    rig: VehicleRig,
    aspect = 1.5,
    fovDeg = 42,
  ): BenchEnterResult {
    const regEntry = TEARDOWN_PART_REGISTRY.find((r) => r.id === targetId)
    if (regEntry && regEntry.kind === 'subpart' && regEntry.subPartIds) {
      return this.enterSubPart(
        regEntry.parentPartId,
        regEntry.subPartIds,
        rig,
        aspect,
        fovDeg,
        regEntry.id,
        regEntry.label,
        regEntry.defaultPreset,
      )
    }
    const resolvedPartId = (regEntry?.parentPartId ?? targetId) as DesignPartId
    return this.enter(resolvedPartId, rig, aspect, fovDeg)
  }

  enterSubPart(
    partId: DesignPartId,
    subPartIds: readonly string[] | string,
    rig: VehicleRig,
    aspect = 1.5,
    fovDeg = 42,
    registryId?: string,
    customLabel?: string,
    preset: BenchCameraPreset = 'iso',
  ): BenchEnterResult {
    const filterSet = new Set(Array.isArray(subPartIds) ? subPartIds : [subPartIds])
    return this.enterInternal(partId, rig, aspect, fovDeg, {
      filterSubPartIds: filterSet,
      activeSubPartId: registryId ?? Array.from(filterSet)[0] ?? null,
      overrideName: customLabel,
      preset,
    })
  }

  enter(partId: DesignPartId, rig: VehicleRig, aspect = 1.5, fovDeg = 42): BenchEnterResult {
    return this.enterInternal(partId, rig, aspect, fovDeg, {})
  }

  private enterInternal(
    partId: DesignPartId,
    rig: VehicleRig,
    aspect: number,
    fovDeg: number,
    options: {
      filterSubPartIds?: Set<string>
      activeSubPartId?: string | null
      overrideName?: string
      preset?: BenchCameraPreset
    },
  ): BenchEnterResult {
    this.clear()
    this.activePartId = partId
    this.activeSubPartTargetId = options.activeSubPartId ?? null
    this.group.visible = true

    const binding = rig.parts[partId]
    const topEntries = binding.movableEntries.filter((e) => e.anchorMode !== 'sub_local')
    const visibleTop = topEntries.filter((e) => e.obj.visible)
    let chosenEntries = visibleTop.length > 0 ? visibleTop : topEntries

    if (
      !options.filterSubPartIds &&
      SINGLE_SPECIMEN_MULTI_CORNER_PARTS.has(partId) &&
      chosenEntries.length > 1
    ) {
      chosenEntries = [chosenEntries[0]]
    }

    rig.root.updateMatrixWorld(true)
    const invRigRoot = rig.root.matrixWorld.clone().invert()
    const subNamesSet = new Set<string>()
    const topExplodeEntries: Array<{ cloned: THREE.Object3D; offset: THREE.Vector3 }> = []

    for (const entry of chosenEntries) {
      const cloned = this.normalizeEntryToRigRoot(entry.obj, entry.assembledPosition, rig, invRigRoot)
      if (options.filterSubPartIds) {
        const matched = this.filterCloneToSubParts(cloned, options.filterSubPartIds)
        if (!matched) continue
      }
      this.normalizeCloneTree(cloned, subNamesSet)
      this.partHolderGroup.add(cloned)

      if (chosenEntries.length > 1) {
        const delta = entry.baseExplodedPosition.clone().sub(entry.baseAssembledPosition)
        topExplodeEntries.push({ cloned, offset: delta })
      }
      if (options.filterSubPartIds && this.partHolderGroup.children.length >= 1) {
        break
      }
    }

    // Companion under-cell serpentine cold plate for full Battery Pack inspection
    if (!options.filterSubPartIds && partId === 'battery_pack') {
      const cpBinding = rig.parts.battery_thermal_plate
      const cpEntry = cpBinding.movableEntries.find((e) => e.anchorMode !== 'sub_local')
      if (cpEntry) {
        const cpClone = this.normalizeEntryToRigRoot(
          cpEntry.obj,
          cpEntry.assembledPosition,
          rig,
          invRigRoot,
        )
        this.normalizeCloneTree(cpClone, subNamesSet)
        this.partHolderGroup.add(cpClone)
        this.explodeRecords.push({
          obj: cpClone,
          assembledPos: cpClone.position.clone(),
          explodedPos: cpClone.position.clone().add(new THREE.Vector3(0, -0.14, 0)),
        })
      }
    }

    // Companion helical gearset & gearbox shell for full EDU (PMSM Motor) inspection
    if (!options.filterSubPartIds && partId === 'pmsm_motor') {
      const primaryMotorObj = chosenEntries[0]?.obj
      const isRearOnly = primaryMotorObj === rig.specHooks.rearEduGroup
      const targetGearbox = isRearOnly
        ? rig.specHooks.rearGearboxGroup
        : rig.specHooks.frontGearboxGroup
      const gbBinding = rig.parts.reduction_gearbox
      const gbTop = gbBinding.movableEntries.find((e) => e.obj === targetGearbox)
      if (gbTop) {
        const gbClone = this.normalizeEntryToRigRoot(
          gbTop.obj,
          gbTop.assembledPosition,
          rig,
          invRigRoot,
        )
        const toStrip: THREE.Object3D[] = []
        gbClone.traverse((child) => {
          if (
            typeof child.userData.subComponentName === 'string' &&
            child.userData.subComponentName.includes('Half-Shafts')
          ) {
            toStrip.push(child)
          }
        })
        for (const sObj of toStrip) {
          sObj.parent?.remove(sObj)
        }
        this.normalizeCloneTree(gbClone, subNamesSet)
        this.partHolderGroup.add(gbClone)
      }
    }

    // Fan out multi-group parts cleanly
    if (!options.filterSubPartIds && topExplodeEntries.length > 1) {
      const isHvHarness = partId === 'hv_busbar_harness'
      if (!isHvHarness) {
        for (const item of topExplodeEntries) {
          this.explodeRecords.push({
            obj: item.cloned,
            assembledPos: item.cloned.position.clone(),
            explodedPos: item.cloned.position.clone().add(item.offset),
          })
        }
      }
    }

    if (
      !options.filterSubPartIds &&
      partId === 'hv_busbar_harness' &&
      this.partHolderGroup.children.length > 0
    ) {
      const rootHarness = this.partHolderGroup.children[0]
      const branches = rootHarness.children
      const center = new THREE.Vector3(1.05, 0.48, 0.0)
      const tmpBox = new THREE.Box3()
      const tmpPt = new THREE.Vector3()
      for (let i = 0; i < branches.length; i++) {
        const branch = branches[i]
        tmpBox.setFromObject(branch)
        tmpBox.getCenter(tmpPt)
        const dir = tmpPt.sub(center)
        if (dir.lengthSq() < 1e-4) dir.set(0, 1, 0)
        dir.normalize().multiplyScalar(0.16)
        dir.y += 0.06 + (i % 3) * 0.035
        this.explodeRecords.push({
          obj: branch,
          assembledPos: branch.position.clone(),
          explodedPos: branch.position.clone().add(dir),
        })
      }
    }

    if (this.explodeRecords.length === 0) {
      this.buildFallbackChildExplodeRecords()
    }

    this.partHolderGroup.position.set(0, 0, 0)
    this.partHolderGroup.updateMatrixWorld(true)

    const rawBox = this.computeTightHardwareBox(this.partHolderGroup)
    const rawSize = new THREE.Vector3()
    const rawCenter = new THREE.Vector3()
    rawBox.getSize(rawSize)
    rawBox.getCenter(rawCenter)

    const maxRawDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.14)
    const pedestalClearance = Math.min(Math.max(maxRawDim * 0.015, 0.008), 0.024)

    this.partHolderGroup.position.set(
      -rawCenter.x,
      pedestalClearance - rawBox.min.y,
      -rawCenter.z,
    )
    this.baseHolderPos.copy(this.partHolderGroup.position)
    this.partHolderGroup.updateMatrixWorld(true)

    this.assembledBounds = this.computeTightHardwareBox(this.partHolderGroup)
    this.assembledBounds.getSize(this.boxSize)
    this.assembledBounds.getCenter(this.boxCenter)

    this.applyExplodePositions(1.0)
    this.partHolderGroup.updateMatrixWorld(true)
    const rawExplodedBox = this.computeTightHardwareBox(this.partHolderGroup)
    this.maxExplodeDropY = Math.max(0.0, this.assembledBounds.min.y - rawExplodedBox.min.y)
    this.partHolderGroup.position.y = this.baseHolderPos.y + this.maxExplodeDropY
    this.partHolderGroup.updateMatrixWorld(true)
    this.explodedBounds = this.computeTightHardwareBox(this.partHolderGroup)

    this.applyExplodePositions(0.0)
    this.partHolderGroup.position.copy(this.baseHolderPos)
    this.partHolderGroup.updateMatrixWorld(true)

    this.liveDimensionsMm = {
      lengthMm: Math.max(1, Math.round(this.boxSize.x * 1000)),
      widthMm: Math.max(1, Math.round(this.boxSize.z * 1000)),
      heightMm: Math.max(1, Math.round(this.boxSize.y * 1000)),
    }
    this.subComponentNames3D = Array.from(subNamesSet)

    if (this.clipPlanes.length > 0) {
      this.setClippingPlanes(this.clipPlanes)
    }

    this.buildCalibratedMeasurementGrid()
    this.buildCadWireframeAndDimensions(this.assembledBounds)

    const framing = this.getFramingPose(options.preset ?? 'iso', aspect, fovDeg)
    return {
      info: {
        partId,
        partName: options.overrideName ?? binding.name,
        liveDimensionsMm: { ...this.liveDimensionsMm },
        subComponentNames3D: [...this.subComponentNames3D],
      },
      framing,
    }
  }

  private buildFallbackChildExplodeRecords(): void {
    const holderRoot = this.partHolderGroup.children[0]
    if (!holderRoot) return
    const candidates = holderRoot.children.filter((c) => c.userData.skipPick !== true)
    if (candidates.length <= 1) return

    const fullBox = this.computeTightHardwareBox(holderRoot)
    const center = new THREE.Vector3()
    fullBox.getCenter(center)
    const size = new THREE.Vector3()
    fullBox.getSize(size)
    const scaleStep = Math.min(Math.max(Math.max(size.x, size.y, size.z) * 0.35, 0.06), 0.22)

    const childBox = new THREE.Box3()
    const childCenter = new THREE.Vector3()
    for (let i = 0; i < candidates.length; i++) {
      const child = candidates[i]
      if (child instanceof THREE.LineSegments) continue
      childBox.setFromObject(child)
      if (childBox.isEmpty()) continue
      childBox.getCenter(childCenter)
      const dir = childCenter.sub(center)
      if (dir.lengthSq() < 1e-5) {
        dir.set(0, 1, 0)
      }
      dir.normalize().multiplyScalar(scaleStep)
      dir.y += i % 2 === 0 ? 0.02 : 0.06
      this.explodeRecords.push({
        obj: child,
        assembledPos: child.position.clone(),
        explodedPos: child.position.clone().add(dir),
      })
    }
  }

  private applyExplodePositions(factor: number): void {
    for (const rec of this.explodeRecords) {
      rec.obj.position.lerpVectors(rec.assembledPos, rec.explodedPos, factor)
    }
    this.partHolderGroup.position.y = this.baseHolderPos.y + this.maxExplodeDropY * factor
  }

  private normalizeCloneTree(
    rootObj: THREE.Object3D,
    subNamesSet: Set<string>,
  ): void {
    const recordedSubPartAncestors = new Map<THREE.Object3D, string>()

    rootObj.traverse((obj) => {
      if (
        obj !== rootObj &&
        obj.userData.assembledPosition instanceof THREE.Vector3 &&
        obj.userData.explodedPosition instanceof THREE.Vector3
      ) {
        obj.position.copy(obj.userData.assembledPosition)
        this.explodeRecords.push({
          obj,
          assembledPos: obj.userData.assembledPosition.clone(),
          explodedPos: obj.userData.explodedPosition.clone(),
        })
        const spId = typeof obj.userData.subPartId === 'string' ? obj.userData.subPartId : ''
        if (spId) recordedSubPartAncestors.set(obj, spId)
      } else if (obj !== rootObj && obj.userData.assembledPosition instanceof THREE.Vector3) {
        obj.position.copy(obj.userData.assembledPosition)
      } else if (
        obj !== rootObj &&
        obj.userData.explodeVector instanceof THREE.Vector3 &&
        obj.userData.explodeVector.lengthSq() > 1e-6
      ) {
        const spId = typeof obj.userData.subPartId === 'string' ? obj.userData.subPartId : ''
        const rootSubId =
          typeof rootObj.userData.subPartId === 'string' ? rootObj.userData.subPartId : ''
        let coveredByAncestor = spId.length > 0 && spId === rootSubId
        let cur: THREE.Object3D | null = obj.parent
        while (!coveredByAncestor && cur && cur !== rootObj) {
          const ancId = recordedSubPartAncestors.get(cur)
          if (ancId !== undefined && ancId === spId) {
            coveredByAncestor = true
          }
          cur = cur.parent
        }
        if (!coveredByAncestor && spId.length > 0) {
          recordedSubPartAncestors.set(obj, spId)
          this.explodeRecords.push({
            obj,
            assembledPos: obj.position.clone(),
            explodedPos: obj.position.clone().add(obj.userData.explodeVector),
          })
        }
      }

      if (
        typeof obj.userData.spinAxis === 'string' &&
        typeof obj.userData.spinRatio === 'number'
      ) {
        const axis = obj.userData.spinAxis as 'x' | 'y' | 'z'
        const spinSource =
          obj.userData.spinSource === 'motor' || obj.userData.spinSource === 'fan'
            ? (obj.userData.spinSource as 'motor' | 'fan')
            : 'wheel'
        const spinDir = typeof obj.userData.spinDir === 'number' ? obj.userData.spinDir : 1
        this.spinRecords.push({
          obj,
          axis,
          ratio: obj.userData.spinRatio,
          spinDir,
          spinSource,
        })
      }

      if (obj instanceof THREE.Mesh) {
        if (obj.userData.preserveVisibility !== true) {
          obj.visible = true
        }
        obj.castShadow = true
        obj.receiveShadow = true
        if (obj instanceof THREE.InstancedMesh) {
          obj.computeBoundingBox()
          obj.computeBoundingSphere()
        }

        const subPartId =
          typeof obj.userData.subPartId === 'string' && obj.userData.subPartId.trim().length > 0
            ? obj.userData.subPartId.trim()
            : typeof obj.parent?.userData.subPartId === 'string'
              ? obj.parent.userData.subPartId.trim()
              : ''

        const subPartName =
          typeof obj.userData.subPartName === 'string' &&
          obj.userData.subPartName.trim().length > 0
            ? obj.userData.subPartName
            : typeof obj.userData.subComponentName === 'string' &&
                obj.userData.subComponentName.trim().length > 0
              ? obj.userData.subComponentName
              : typeof obj.userData.partName === 'string'
                ? obj.userData.partName
                : 'Component Assembly'

        subNamesSet.add(subPartName)

        const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material
        let clonedMat: THREE.Material | null = null
        let baseColorHex = 0x8b949e
        let baseEmissiveHex = 0x000000
        let baseEmissiveIntensity = 0.0
        let baseTransparent = false
        let baseOpacity = 1.0
        let baseDepthWrite = true
        let shaderKind: ShaderKind | null = null
        let thermalRole: ThermalRole | null = null
        const moduleId = typeof obj.userData.moduleId === 'number' ? obj.userData.moduleId : null

        if (origMat instanceof THREE.MeshStandardMaterial) {
          const stdClone = origMat.clone()
          baseColorHex =
            typeof origMat.userData.baseColorHex === 'number'
              ? origMat.userData.baseColorHex
              : origMat.color.getHex()
          baseEmissiveHex =
            typeof origMat.userData.baseEmissiveHex === 'number'
              ? origMat.userData.baseEmissiveHex
              : origMat.emissive.getHex()
          baseEmissiveIntensity = origMat.userData.baseEmissiveHex ? 0.16 : 0.0
          baseTransparent = Boolean(origMat.userData.baseTransparent)
          baseOpacity =
            typeof origMat.userData.baseOpacity === 'number' ? origMat.userData.baseOpacity : 1.0
          baseDepthWrite =
            typeof origMat.userData.baseDepthWrite === 'boolean'
              ? origMat.userData.baseDepthWrite
              : !baseTransparent

          if (
            origMat.userData.thermalRole === 'brake_rotor' ||
            origMat.userData.thermalRole === 'brake_caliper' ||
            origMat.userData.thermalRole === 'edu_housing' ||
            origMat.userData.thermalRole === 'edu_stator' ||
            origMat.userData.thermalRole === 'gearbox'
          ) {
            thermalRole = origMat.userData.thermalRole
          }

          stdClone.color.setHex(baseColorHex)
          stdClone.emissive.setHex(baseEmissiveHex)
          stdClone.emissiveIntensity = baseEmissiveIntensity
          stdClone.transparent = baseTransparent
          stdClone.opacity = baseOpacity
          stdClone.depthWrite = baseDepthWrite
          stdClone.clippingPlanes = this.clipPlanes
          stdClone.clipShadows = true
          obj.material = stdClone
          clonedMat = stdClone
          this.ownedMaterials.add(stdClone)
        } else if (origMat instanceof THREE.ShaderMaterial) {
          const shClone = origMat.clone()
          const rawKind = origMat.userData.shaderKind
          if (rawKind === 'energy_flow' || rawKind === 'coolant_flow') {
            shaderKind = rawKind
          } else {
            shaderKind = 'thermal_module'
          }
          if (shClone.uniforms.uDimmed) shClone.uniforms.uDimmed.value = 0.0
          if (shClone.uniforms.uSelected) shClone.uniforms.uSelected.value = 0.0
          shClone.clipping = true
          shClone.clippingPlanes = this.clipPlanes
          obj.material = shClone
          clonedMat = shClone
          this.ownedMaterials.add(shClone)
        }

        const record: ClonedMeshRecord = {
          mesh: obj,
          subPartId,
          subPartName,
          subComponentName: subPartName,
          clonedMat,
          baseColorHex,
          baseEmissiveHex,
          baseEmissiveIntensity,
          baseTransparent,
          baseOpacity,
          baseDepthWrite,
          shaderKind,
          moduleId,
          thermalRole,
        }
        this.clonedMeshes.push(record)
        if (obj.userData.skipPick !== true) {
          this.pickableMeshes.push(obj)
        }
      } else if (obj instanceof THREE.LineSegments) {
        obj.visible = true
        const subPartId =
          typeof obj.userData.subPartId === 'string'
            ? obj.userData.subPartId
            : typeof obj.parent?.userData.subPartId === 'string'
              ? obj.parent.userData.subPartId
              : ''
        const subName =
          typeof obj.userData.subPartName === 'string' && obj.userData.subPartName.trim().length > 0
            ? obj.userData.subPartName
            : typeof obj.userData.subComponentName === 'string' &&
                obj.userData.subComponentName.trim().length > 0
              ? obj.userData.subComponentName
              : typeof obj.parent?.userData.subComponentName === 'string'
                ? obj.parent.userData.subComponentName
                : ''
        if (obj.material instanceof THREE.LineBasicMaterial) {
          const edgeClone = obj.material.clone()
          edgeClone.color.setHex(0x64748b)
          edgeClone.opacity = 0.42
          edgeClone.transparent = true
          edgeClone.clippingPlanes = this.clipPlanes
          obj.material = edgeClone
          this.ownedMaterials.add(edgeClone)
          this.clonedEdges.push({
            line: obj,
            subPartId,
            subComponentName: subName,
            baseColorHex: 0x64748b,
            baseOpacity: 0.42,
          })
        }
      }
    })
  }

  private isChainVisible(obj: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj
    while (cur !== null) {
      if (!cur.visible) return false
      cur = cur.parent
    }
    return true
  }

  private computeTightHardwareBox(rootObj: THREE.Object3D): THREE.Box3 {
    const box = new THREE.Box3()
    const temp = new THREE.Box3()
    rootObj.traverse((obj) => {
      if (obj instanceof THREE.Mesh && this.isChainVisible(obj)) {
        if (obj instanceof THREE.InstancedMesh) {
          obj.computeBoundingBox()
        } else {
          obj.geometry.computeBoundingBox()
        }
        const geomBox =
          obj instanceof THREE.InstancedMesh ? obj.boundingBox : obj.geometry.boundingBox
        if (geomBox) {
          temp.copy(geomBox).applyMatrix4(obj.matrixWorld)
          box.union(temp)
        }
      }
    })
    if (box.isEmpty()) {
      box.set(new THREE.Vector3(-0.2, 0.0, -0.2), new THREE.Vector3(0.2, 0.25, 0.2))
    }
    return box
  }

  /**
   * Calibrated matte graphite CAE metrology floor grid with Cartesian scale graduations
   * and contact shadow grounding — clean desktop engineering aesthetic without decorative glow.
   */
  private buildCalibratedMeasurementGrid(): void {
    const horizSpan = Math.max(this.boxSize.x, this.boxSize.z, 0.24)
    const halfGrid = Math.max(horizSpan * 1.15, 0.4)
    const stepMinor = halfGrid > 1.2 ? 0.1 : 0.05
    const stepMajor = stepMinor * 4

    // Subtle matte graphite inspection floor disc
    const baseGeom = new THREE.CylinderGeometry(halfGrid * 1.04, halfGrid * 1.06, 0.014, 64)
    this.ownedGeometries.add(baseGeom)
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x111419,
      metalness: 0.2,
      roughness: 0.88,
      envMapIntensity: 0.25,
    })
    this.ownedMaterials.add(baseMat)
    const floorDisc = new THREE.Mesh(baseGeom, baseMat)
    floorDisc.position.y = -0.008
    floorDisc.receiveShadow = true
    this.turntableGroup.add(floorDisc)

    // Soft contact shadow decal directly underneath specimen
    const contactTex = createBenchContactTexture()
    this.ownedTextures.add(contactTex)
    const contactGeom = new THREE.PlaneGeometry(this.boxSize.x * 1.38, this.boxSize.z * 1.38)
    contactGeom.rotateX(-Math.PI / 2)
    this.ownedGeometries.add(contactGeom)
    const contactMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
    this.ownedMaterials.add(contactMat)
    const contactMesh = new THREE.Mesh(contactGeom, contactMat)
    contactMesh.position.y = 0.0005
    this.turntableGroup.add(contactMesh)

    // Minor and major Cartesian engineering measurement lines clipped softly to inspection circle
    const minorPts: THREE.Vector3[] = []
    const majorPts: THREE.Vector3[] = []
    const steps = Math.floor(halfGrid / stepMinor)
    for (let i = -steps; i <= steps; i++) {
      const coord = i * stepMinor
      if (Math.abs(coord) >= halfGrid) continue
      const chord = Math.sqrt(Math.max(0, halfGrid * halfGrid - coord * coord))
      const isMajor = Math.abs(Math.round(coord / stepMajor) * stepMajor - coord) < 1e-4
      const targetArr = isMajor ? majorPts : minorPts
      targetArr.push(
        new THREE.Vector3(coord, 0.0012, -chord),
        new THREE.Vector3(coord, 0.0012, chord),
        new THREE.Vector3(-chord, 0.0012, coord),
        new THREE.Vector3(chord, 0.0012, coord),
      )
    }

    if (minorPts.length > 0) {
      const gMin = new THREE.BufferGeometry().setFromPoints(minorPts)
      this.ownedGeometries.add(gMin)
      const mMin = new THREE.LineBasicMaterial({
        color: 0x222933,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
      this.ownedMaterials.add(mMin)
      this.turntableGroup.add(new THREE.LineSegments(gMin, mMin))
    }

    if (majorPts.length > 0) {
      const gMaj = new THREE.BufferGeometry().setFromPoints(majorPts)
      this.ownedGeometries.add(gMaj)
      const mMaj = new THREE.LineBasicMaterial({
        color: 0x353f4e,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
      this.ownedMaterials.add(mMaj)
      this.turntableGroup.add(new THREE.LineSegments(gMaj, mMaj))
    }

    // Perimeter degree ring + restrained datum ticks
    const ringPts: THREE.Vector3[] = []
    const segs = 96
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2
      const a1 = ((i + 1) / segs) * Math.PI * 2
      ringPts.push(
        new THREE.Vector3(Math.cos(a0) * halfGrid, 0.0016, Math.sin(a0) * halfGrid),
        new THREE.Vector3(Math.cos(a1) * halfGrid, 0.0016, Math.sin(a1) * halfGrid),
      )
    }
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = THREE.MathUtils.degToRad(deg)
      const inner = halfGrid * (deg % 90 === 0 ? 0.91 : deg % 45 === 0 ? 0.94 : 0.97)
      ringPts.push(
        new THREE.Vector3(Math.cos(rad) * inner, 0.0016, Math.sin(rad) * inner),
        new THREE.Vector3(Math.cos(rad) * halfGrid, 0.0016, Math.sin(rad) * halfGrid),
      )
    }
    const ringGeom = new THREE.BufferGeometry().setFromPoints(ringPts)
    this.ownedGeometries.add(ringGeom)
    const ringMat = new THREE.LineBasicMaterial({
      color: 0x4b5563,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
    this.ownedMaterials.add(ringMat)
    this.turntableGroup.add(new THREE.LineSegments(ringGeom, ringMat))
  }

  private buildCadWireframeAndDimensions(box: THREE.Box3): void {
    const maxDim = Math.max(this.boxSize.x, this.boxSize.y, this.boxSize.z, 0.14)
    const pad = Math.min(Math.max(maxDim * 0.025, 0.006), 0.032)

    const minX = box.min.x - pad
    const maxX = box.max.x + pad
    const minY = Math.max(0.004, box.min.y - pad * 0.45)
    const maxY = box.max.y + pad
    const minZ = box.min.z - pad
    const maxZ = box.max.z + pad

    const w = maxX - minX
    const h = maxY - minY
    const d = maxZ - minZ

    const rawBoxGeom = new THREE.BoxGeometry(w, h, d)
    const edgesGeom = new THREE.EdgesGeometry(rawBoxGeom)
    rawBoxGeom.dispose()
    this.ownedGeometries.add(edgesGeom)

    const boxEdgeMat = new THREE.LineBasicMaterial({
      color: 0x475569,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    })
    this.ownedMaterials.add(boxEdgeMat)
    const boxEdges = new THREE.LineSegments(edgesGeom, boxEdgeMat)
    boxEdges.position.set((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5)
    this.cadOverlayGroup.add(boxEdges)

    const leg = Math.min(w, h, d) * 0.18
    const bracketLen = Math.min(Math.max(leg, 0.014), 0.09)
    const cornerPts: THREE.Vector3[] = []
    for (const sx of [minX, maxX]) {
      const dx = sx === minX ? bracketLen : -bracketLen
      for (const sy of [minY, maxY]) {
        const dy = sy === minY ? bracketLen : -bracketLen
        for (const sz of [minZ, maxZ]) {
          const dz = sz === minZ ? bracketLen : -bracketLen
          cornerPts.push(new THREE.Vector3(sx, sy, sz), new THREE.Vector3(sx + dx, sy, sz))
          cornerPts.push(new THREE.Vector3(sx, sy, sz), new THREE.Vector3(sx, sy + dy, sz))
          cornerPts.push(new THREE.Vector3(sx, sy, sz), new THREE.Vector3(sx, sy, sz + dz))
        }
      }
    }
    const cornerGeom = new THREE.BufferGeometry().setFromPoints(cornerPts)
    this.ownedGeometries.add(cornerGeom)
    const cornerMat = new THREE.LineBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    })
    this.ownedMaterials.add(cornerMat)
    this.cadOverlayGroup.add(new THREE.LineSegments(cornerGeom, cornerMat))

    const offset = Math.min(Math.max(maxDim * 0.13, 0.036), 0.21)
    const gap = Math.min(Math.max(maxDim * 0.02, 0.006), 0.02)
    const tick = Math.min(Math.max(offset * 0.16, 0.008), 0.026)

    const dimPrimaryMat = new THREE.LineBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
    const dimHeightMat = new THREE.LineBasicMaterial({
      color: 0xd97706,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
    this.ownedMaterials.add(dimPrimaryMat)
    this.ownedMaterials.add(dimHeightMat)

    const lz = maxZ + offset
    const lPts = [
      new THREE.Vector3(minX, minY, lz),
      new THREE.Vector3(maxX, minY, lz),
      new THREE.Vector3(minX, minY, maxZ + gap),
      new THREE.Vector3(minX, minY, lz + gap * 1.4),
      new THREE.Vector3(maxX, minY, maxZ + gap),
      new THREE.Vector3(maxX, minY, lz + gap * 1.4),
      new THREE.Vector3(minX, minY, lz),
      new THREE.Vector3(minX + tick, minY, lz - tick * 0.55),
      new THREE.Vector3(minX, minY, lz),
      new THREE.Vector3(minX + tick, minY, lz + tick * 0.55),
      new THREE.Vector3(maxX, minY, lz),
      new THREE.Vector3(maxX - tick, minY, lz - tick * 0.55),
      new THREE.Vector3(maxX, minY, lz),
      new THREE.Vector3(maxX - tick, minY, lz + tick * 0.55),
    ]
    const lGeom = new THREE.BufferGeometry().setFromPoints(lPts)
    this.ownedGeometries.add(lGeom)
    this.cadOverlayGroup.add(new THREE.LineSegments(lGeom, dimPrimaryMat))

    const wx = maxX + offset
    const wPts = [
      new THREE.Vector3(wx, minY, minZ),
      new THREE.Vector3(wx, minY, maxZ),
      new THREE.Vector3(maxX + gap, minY, minZ),
      new THREE.Vector3(wx + gap * 1.4, minY, minZ),
      new THREE.Vector3(maxX + gap, minY, maxZ),
      new THREE.Vector3(wx + gap * 1.4, minY, maxZ),
      new THREE.Vector3(wx, minY, minZ),
      new THREE.Vector3(wx - tick * 0.55, minY, minZ + tick),
      new THREE.Vector3(wx, minY, minZ),
      new THREE.Vector3(wx + tick * 0.55, minY, minZ + tick),
      new THREE.Vector3(wx, minY, maxZ),
      new THREE.Vector3(wx - tick * 0.55, minY, maxZ - tick),
      new THREE.Vector3(wx, minY, maxZ),
      new THREE.Vector3(wx + tick * 0.55, minY, maxZ - tick),
    ]
    const wGeom = new THREE.BufferGeometry().setFromPoints(wPts)
    this.ownedGeometries.add(wGeom)
    this.cadOverlayGroup.add(new THREE.LineSegments(wGeom, dimPrimaryMat))

    const hx = minX - offset
    const hPts = [
      new THREE.Vector3(hx, minY, maxZ),
      new THREE.Vector3(hx, maxY, maxZ),
      new THREE.Vector3(minX - gap, minY, maxZ),
      new THREE.Vector3(hx - gap * 1.4, minY, maxZ),
      new THREE.Vector3(minX - gap, maxY, maxZ),
      new THREE.Vector3(hx - gap * 1.4, maxY, maxZ),
      new THREE.Vector3(hx, minY, maxZ),
      new THREE.Vector3(hx - tick * 0.55, minY + tick, maxZ),
      new THREE.Vector3(hx, minY, maxZ),
      new THREE.Vector3(hx + tick * 0.55, minY + tick, maxZ),
      new THREE.Vector3(hx, maxY, maxZ),
      new THREE.Vector3(hx - tick * 0.55, maxY - tick, maxZ),
      new THREE.Vector3(hx, maxY, maxZ),
      new THREE.Vector3(hx + tick * 0.55, maxY - tick, maxZ),
    ]
    const hGeom = new THREE.BufferGeometry().setFromPoints(hPts)
    this.ownedGeometries.add(hGeom)
    this.cadOverlayGroup.add(new THREE.LineSegments(hGeom, dimHeightMat))

    const badgeL = createDimensionBadgeSprite(
      `L ${this.liveDimensionsMm.lengthMm} mm`,
      '#60A5FA',
      this.ownedTextures,
      this.ownedMaterials,
    )
    badgeL.sprite.position.set((minX + maxX) * 0.5, minY + tick * 1.15, lz + tick * 0.8)
    this.cadOverlayGroup.add(badgeL.sprite)

    const badgeW = createDimensionBadgeSprite(
      `W ${this.liveDimensionsMm.widthMm} mm`,
      '#60A5FA',
      this.ownedTextures,
      this.ownedMaterials,
    )
    badgeW.sprite.position.set(wx + tick * 0.8, minY + tick * 1.15, (minZ + maxZ) * 0.5)
    this.cadOverlayGroup.add(badgeW.sprite)

    const badgeH = createDimensionBadgeSprite(
      `H ${this.liveDimensionsMm.heightMm} mm`,
      '#D97706',
      this.ownedTextures,
      this.ownedMaterials,
    )
    badgeH.sprite.position.set(hx - tick * 1.6, (minY + maxY) * 0.5, maxZ)
    this.cadOverlayGroup.add(badgeH.sprite)

    this.badgeEntries.push(badgeL, badgeW, badgeH)
  }

  getFramingPose(preset: BenchCameraPreset, aspect = 1.5, fovDeg = 42): BenchFramingPose {
    const dir = PRESET_VIEW_DIRS[preset].clone()
    const halfFovRad = THREE.MathUtils.degToRad(fovDeg * 0.5)
    const tanHalfV = Math.tan(halfFovRad)
    const tanHalfH = Math.max(tanHalfV * Math.max(aspect, 0.5), 0.1)

    const maxSpan = Math.max(this.boxSize.x, this.boxSize.y, this.boxSize.z, 0.16)
    const horizEnvelope = Math.hypot(this.boxSize.x, this.boxSize.z) * 0.62
    const vertEnvelope = Math.max(this.boxSize.y * 0.68, maxSpan * 0.35)

    const distForV = (vertEnvelope * 1.38) / tanHalfV
    const distForH = (horizEnvelope * 1.28) / tanHalfH
    const fitDistance = Math.max(distForV, distForH, maxSpan * 1.45, 0.42)

    const target = this.boxCenter.clone()
    const position = target.clone().addScaledVector(dir, fitDistance)
    const orthoHalfHeight = Math.max(vertEnvelope * 1.38, horizEnvelope / Math.max(aspect, 0.6), 0.22)

    return {
      position,
      target,
      minDistance: Math.max(maxSpan * 0.42, 0.14),
      maxDistance: Math.max(fitDistance * 4.5, 3.0),
      orthoHalfHeight,
    }
  }

  raycastSubPart(ndcX: number, ndcY: number, camera: THREE.Camera): BenchSubPartHit | null {
    if (this.activePartId === null || this.pickableMeshes.length === 0) return null
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera)
    const hits = this.raycaster.intersectObjects(this.pickableMeshes, false)
    for (const hit of hits) {
      if (!hit.object.visible) continue
      const rec = this.clonedMeshes.find((m) => m.mesh === hit.object)
      if (!rec) continue
      return {
        subPartId: rec.subPartId || rec.subComponentName,
        subPartName: rec.subPartName,
        hitPoint: hit.point.clone(),
      }
    }
    return null
  }

  handlePointerMove(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
  ): { subPartId: string; subPartName: string } | null {
    const hit = this.raycastSubPart(ndcX, ndcY, camera)
    const nextHover = hit ? hit.subPartId : null
    if (nextHover !== this.hoveredSubPartId) {
      this.hoveredSubPartId = nextHover
      if (!this.isolatedSubPartId) {
        this.applySubPartHighlightState()
      }
    }
    return hit ? { subPartId: hit.subPartId, subPartName: hit.subPartName } : null
  }

  handlePointerClick(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    soloVisibility = false,
  ): { subPartId: string; subPartName: string } | null {
    const hit = this.raycastSubPart(ndcX, ndcY, camera)
    if (!hit) {
      this.setIsolatedSubPart(null)
      return null
    }
    if (this.isolatedSubPartId === hit.subPartId) {
      this.setIsolatedSubPart(null)
      return null
    }
    this.setIsolatedSubPart(hit.subPartId, soloVisibility)
    return { subPartId: hit.subPartId, subPartName: hit.subPartName }
  }

  setIsolatedSubPart(subPartIdOrQuery: string | null, soloVisibility = false): void {
    const normalized =
      subPartIdOrQuery && subPartIdOrQuery.trim().length > 0 ? subPartIdOrQuery.trim() : null
    this.isolatedSubPartId = normalized
    this.isolateSoloVisibility = soloVisibility
    this.applySubPartHighlightState()
  }

  getIsolatedSubPart(): string | null {
    return this.isolatedSubPartId
  }

  getHoveredSubPart(): string | null {
    return this.hoveredSubPartId
  }

  setHighlightedSubComponent(query: string | null): void {
    const normalized = query && query.trim().length > 0 ? query.trim() : null
    if (normalized === this.highlightedQuery) return
    this.highlightedQuery = normalized
    this.applySubPartHighlightState()
  }

  private applySubPartHighlightState(): void {
    const activeQuery =
      this.isolatedSubPartId ?? this.highlightedQuery ?? this.hoveredSubPartId ?? null
    if (activeQuery === null) {
      for (const rec of this.clonedMeshes) {
        if (rec.mesh.userData.preserveVisibility !== true) {
          rec.mesh.visible = true
        }
      }
      this.restoreAllMeshAppearances()
      return
    }

    const matchedFlags = this.clonedMeshes.map((rec) =>
      matchesSubComponentQuery(rec.subComponentName, rec.subPartId, activeQuery),
    )
    const matchCount = matchedFlags.filter(Boolean).length
    const isStrictSubset = matchCount > 0 && matchCount < this.clonedMeshes.length
    const hideOthers = this.isolatedSubPartId !== null && this.isolateSoloVisibility && isStrictSubset

    for (let i = 0; i < this.clonedMeshes.length; i++) {
      const rec = this.clonedMeshes[i]
      const matched = matchCount === 0 || matchedFlags[i]
      if (rec.mesh.userData.preserveVisibility !== true) {
        rec.mesh.visible = hideOthers ? matched : true
      }

      const mat = rec.clonedMat
      if (!mat) continue

      if (mat instanceof THREE.MeshStandardMaterial) {
        if (matched) {
          mat.color.setHex(rec.baseColorHex)
          mat.emissive.setHex(0x60a5fa)
          mat.emissiveIntensity = isStrictSubset ? 0.34 : 0.2
          mat.transparent = rec.baseTransparent
          mat.opacity = rec.baseOpacity
          mat.depthWrite = rec.baseDepthWrite
        } else {
          mat.color.setHex(rec.baseColorHex)
          mat.emissive.setHex(rec.baseEmissiveHex)
          mat.emissiveIntensity = 0.0
          mat.transparent = true
          mat.opacity = 0.14
          mat.depthWrite = false
        }
      } else if (mat instanceof THREE.ShaderMaterial) {
        if (rec.shaderKind === 'thermal_module') {
          if (mat.uniforms.uDimmed) {
            mat.uniforms.uDimmed.value = matched ? 0.0 : 0.88
          }
          if (mat.uniforms.uSelected) {
            mat.uniforms.uSelected.value = matched ? 0.95 : 0.0
          }
        } else if (mat.uniforms.uDimmed) {
          mat.uniforms.uDimmed.value = matched ? 0.0 : 0.88
        }
      }
    }

    for (const edge of this.clonedEdges) {
      edge.line.visible = !hideOthers || matchesSubComponentQuery(edge.subComponentName, edge.subPartId, activeQuery)
      if (!(edge.line.material instanceof THREE.LineBasicMaterial)) continue
      const matched =
        matchCount === 0 ||
        ((edge.subComponentName.length > 0 || edge.subPartId.length > 0) &&
          matchesSubComponentQuery(edge.subComponentName, edge.subPartId, activeQuery))
      if (matched) {
        edge.line.material.color.setHex(0x60a5fa)
        edge.line.material.opacity = isStrictSubset ? 0.92 : 0.8
      } else {
        edge.line.material.color.setHex(0x334155)
        edge.line.material.opacity = isStrictSubset ? 0.12 : 0.42
      }
    }
  }

  private restoreAllMeshAppearances(): void {
    for (const rec of this.clonedMeshes) {
      const mat = rec.clonedMat
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.color.setHex(rec.baseColorHex)
        mat.emissive.setHex(rec.baseEmissiveHex)
        mat.emissiveIntensity = rec.baseEmissiveIntensity
        mat.transparent = rec.baseTransparent
        mat.opacity = rec.baseOpacity
        mat.depthWrite = rec.baseDepthWrite
      } else if (mat instanceof THREE.ShaderMaterial) {
        if (mat.uniforms.uDimmed) mat.uniforms.uDimmed.value = 0.0
        if (mat.uniforms.uSelected) mat.uniforms.uSelected.value = 0.0
      }
    }
    for (const edge of this.clonedEdges) {
      edge.line.visible = true
      if (edge.line.material instanceof THREE.LineBasicMaterial) {
        edge.line.material.color.setHex(edge.baseColorHex)
        edge.line.material.opacity = edge.baseOpacity
      }
    }
  }

  update(camera: THREE.Camera, target: THREE.Vector3, telemetry: BenchTelemetryInput): void {
    if (this.activePartId === null) return

    // 1. Smoothly animate internal sub-assembly explode separation
    const expAlpha = 1.0 - Math.exp(-9.0 * telemetry.dt)
    if (Math.abs(this.targetInternalExplode - this.displayedInternalExplode) > 0.0002) {
      this.displayedInternalExplode +=
        (this.targetInternalExplode - this.displayedInternalExplode) * expAlpha
      if (Math.abs(this.targetInternalExplode - this.displayedInternalExplode) <= 0.0002) {
        this.displayedInternalExplode = this.targetInternalExplode
      }
      this.applyExplodePositions(this.displayedInternalExplode)
    }

    // 2. Telemetry-driven rotational kinematics
    const wheelOmega = telemetry.speedMps / WHEEL_RADIUS_M
    const rawMotorOmega = (Math.abs(telemetry.motorRpm) * Math.PI * 2.0) / 60.0
    const dutyNorm = Math.min(Math.max(telemetry.pumpDutyPct / 100.0, 0.0), 1.0)
    const fanOmega = 2.0 + 18.0 * dutyNorm

    for (let i = 0; i < this.spinRecords.length; i++) {
      const sp = this.spinRecords[i]
      let omega = 0.0
      if (sp.spinSource === 'fan') {
        omega = fanOmega
      } else if (sp.spinSource === 'motor') {
        omega = rawMotorOmega > 0.05 ? rawMotorOmega : wheelOmega * sp.ratio
      } else {
        omega = wheelOmega * sp.ratio
      }
      if (sp.axis === 'x') {
        sp.obj.rotation.x += omega * sp.spinDir * telemetry.dt
      } else if (sp.axis === 'y') {
        sp.obj.rotation.y += omega * sp.spinDir * telemetry.dt
      } else {
        sp.obj.rotation.z -= omega * sp.spinDir * telemetry.dt
      }
    }

    // 3. Directional flow shaders, thermal module shaders, and subtle thermal heatmap tinting
    const packStatus = telemetry.partStatuses.battery_pack ?? 'NOMINAL'
    const packHealthHex = HEALTH_COLORS_HEX[packStatus]
    const inHealthMode = telemetry.displayMode === 'health'
    const thermalActive = !inHealthMode && telemetry.thermalOverlayEnabled
    const isSubHighlighted =
      this.isolatedSubPartId !== null ||
      this.highlightedQuery !== null ||
      this.hoveredSubPartId !== null

    for (let i = 0; i < this.clonedMeshes.length; i++) {
      const rec = this.clonedMeshes[i]
      const mat = rec.clonedMat
      if (!mat) continue

      if (mat instanceof THREE.ShaderMaterial) {
        if (rec.shaderKind === 'thermal_module') {
          const modIdx = rec.moduleId ?? 0
          const tempC = telemetry.moduleTempsC[modIdx] ?? 25.0
          if (mat.uniforms.uTemp) mat.uniforms.uTemp.value = tempC
          if (mat.uniforms.uTime) mat.uniforms.uTime.value = telemetry.simTimeS
          if (mat.uniforms.uFaultIntensity) {
            mat.uniforms.uFaultIntensity.value = telemetry.faultIntensity
          }
          if (mat.uniforms.uHealthMode) {
            mat.uniforms.uHealthMode.value = inHealthMode ? 1.0 : 0.0
          }
          if (mat.uniforms.uThermalOverlay) {
            mat.uniforms.uThermalOverlay.value = telemetry.thermalOverlayEnabled ? 1.0 : 0.0
          }
          if (mat.uniforms.uHealthColor) {
            (mat.uniforms.uHealthColor.value as THREE.Color).setHex(packHealthHex)
          }
        } else if (rec.shaderKind === 'energy_flow') {
          if (mat.uniforms.uPhase) mat.uniforms.uPhase.value = telemetry.flowPhase
          if (mat.uniforms.uIntensity) mat.uniforms.uIntensity.value = telemetry.flowIntensity
          if (mat.uniforms.uIsRegen) mat.uniforms.uIsRegen.value = telemetry.isRegen ? 1.0 : 0.0
        } else if (rec.shaderKind === 'coolant_flow') {
          if (mat.uniforms.uPhase) mat.uniforms.uPhase.value = telemetry.coolantPhase
          if (mat.uniforms.uIntensity) mat.uniforms.uIntensity.value = telemetry.coolantIntensity
        }
      } else if (
        !isSubHighlighted &&
        rec.thermalRole !== null &&
        mat instanceof THREE.MeshStandardMaterial
      ) {
        if (thermalActive) {
          if (rec.thermalRole === 'brake_rotor') {
            applySubtleThermalHeatmapTint(mat, telemetry.brakeTempC, {
              onsetTempC: 45,
              criticalTempC: 205,
              maxAlbedoMix: 0.52,
              maxEmissive: 0.56,
              simTimeS: telemetry.simTimeS,
              baseColorHex: rec.baseColorHex,
              baseEmissiveHex: rec.baseEmissiveHex,
            })
          } else if (rec.thermalRole === 'brake_caliper') {
            applySubtleThermalHeatmapTint(mat, telemetry.brakeTempC, {
              onsetTempC: 55,
              criticalTempC: 215,
              maxAlbedoMix: 0.22,
              maxEmissive: 0.16,
              simTimeS: telemetry.simTimeS,
              baseColorHex: rec.baseColorHex,
              baseEmissiveHex: rec.baseEmissiveHex,
            })
          } else if (rec.thermalRole === 'edu_housing') {
            applySubtleThermalHeatmapTint(mat, telemetry.motorTempC, {
              onsetTempC: 30,
              criticalTempC: 115,
              maxAlbedoMix: 0.34,
              maxEmissive: 0.24,
              coolBaselineMix: 0.05,
              simTimeS: telemetry.simTimeS,
              baseColorHex: rec.baseColorHex,
              baseEmissiveHex: rec.baseEmissiveHex,
            })
          } else if (rec.thermalRole === 'edu_stator') {
            applySubtleThermalHeatmapTint(mat, telemetry.motorTempC, {
              onsetTempC: 34,
              criticalTempC: 120,
              maxAlbedoMix: 0.4,
              maxEmissive: 0.3,
              simTimeS: telemetry.simTimeS,
              baseColorHex: rec.baseColorHex,
              baseEmissiveHex: rec.baseEmissiveHex,
            })
          } else if (rec.thermalRole === 'gearbox') {
            applySubtleThermalHeatmapTint(mat, telemetry.gearboxTempC, {
              onsetTempC: 30,
              criticalTempC: 110,
              maxAlbedoMix: 0.32,
              maxEmissive: 0.22,
              coolBaselineMix: 0.04,
              simTimeS: telemetry.simTimeS,
              baseColorHex: rec.baseColorHex,
              baseEmissiveHex: rec.baseEmissiveHex,
            })
          }
        } else {
          mat.color.setHex(rec.baseColorHex)
          mat.emissive.setHex(rec.baseEmissiveHex)
          mat.emissiveIntensity = rec.baseEmissiveIntensity
        }
      }
    }

    // 4. Keep dimension callout sprites crisp across camera zoom
    if (this.badgeEntries.length === 0) return

    let visibleSpanHeight = 1.0
    if (camera instanceof THREE.OrthographicCamera) {
      visibleSpanHeight = Math.abs(camera.top - camera.bottom) / Math.max(camera.zoom, 0.1)
    } else if (camera instanceof THREE.PerspectiveCamera) {
      const dist = Math.max(camera.position.distanceTo(target), 0.12)
      visibleSpanHeight = 2.0 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5))
    }

    const badgeWorldH = Math.min(Math.max(visibleSpanHeight * 0.044, 0.016), 0.24)
    for (const badge of this.badgeEntries) {
      badge.sprite.scale.set(badgeWorldH * badge.aspect, badgeWorldH, 1.0)
    }
  }

  clear(): void {
    this.activePartId = null
    this.activeSubPartTargetId = null
    this.highlightedQuery = null
    this.hoveredSubPartId = null
    this.isolatedSubPartId = null
    this.isolateSoloVisibility = false
    this.targetInternalExplode = 0.0
    this.displayedInternalExplode = 0.0
    this.maxExplodeDropY = 0.0
    this.group.visible = false

    this.turntableGroup.clear()
    this.partHolderGroup.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose()
      }
    })
    this.partHolderGroup.clear()
    this.partHolderGroup.position.set(0, 0, 0)
    this.cadOverlayGroup.clear()
    this.clonedMeshes = []
    this.pickableMeshes = []
    this.clonedEdges = []
    this.explodeRecords = []
    this.spinRecords = []
    this.badgeEntries = []

    for (const geom of this.ownedGeometries) {
      geom.dispose()
    }
    for (const mat of this.ownedMaterials) {
      mat.dispose()
    }
    for (const tex of this.ownedTextures) {
      tex.dispose()
    }
    this.ownedGeometries.clear()
    this.ownedMaterials.clear()
    this.ownedTextures.clear()
  }

  dispose(): void {
    this.clear()
  }
}
