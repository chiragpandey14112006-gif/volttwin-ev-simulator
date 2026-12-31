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
  iso: new THREE.Vector3(0.76, 0.48, 0.80).normalize(),
  front: new THREE.Vector3(1.0, 0.14, 0.0).normalize(),
  side: new THREE.Vector3(0.0, 0.16, 1.0).normalize(),
  top: new THREE.Vector3(0.001, 1.0, 0.001).normalize(),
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
  NOMINAL: 0x38bdf8,
  ELEVATED: 0xf59e0b,
  DEGRADED: 0xea580c,
  CRITICAL: 0xef4444,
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
  bdu_pyro_shunt: ['pyro', 'shunt', 'contactor', 'msd', 'disconnect'],
  pack_structural_tray: ['crash-frame', 'tray', 'flange'],
  vent_breather_valve: ['top cover', 'cover plate', 'bolted'],
  flat_wire_stator: ['stator', 'hairpin', 'winding'],
  hairpin_stator: ['stator', 'hairpin', 'winding'],
  ipm_rotor: ['rotor', 'shaft'],
  ipm_magnet_rotor: ['rotor', 'shaft'],
  rotor_bearings: ['motor housing', 'split cast-al'],
  hybrid_shaft_bearings: ['motor housing', 'split cast-al'],
  rotor_resolver: ['subframe mount', 'bushing'],
  resolver_angle_sensor: ['rotor', 'shaft'],
  input_pinion: ['helical', 'gearset'],
  input_pinion_shaft: ['helical', 'gearset'],
  bull_gearset: ['helical', 'gearset'],
  intermediate_gear_pair: ['helical', 'gearset'],
  diff_carrier: ['differential', 'carrier', 'cage'],
  open_bevel_differential: ['differential', 'carrier', 'cage'],
  park_pawl_seals: ['gearbox housing', 'half-shaft', 'boot'],
  park_pawl_lubrication: ['gearbox housing', 'half-shaft', 'boot'],
  igbt_bridge: ['igbt', 'mosfet', 'power module'],
  six_pack_power_stage: ['igbt', 'mosfet', 'power module'],
  dc_link_caps: ['dc-link', 'capacitor'],
  dc_link_film_cap: ['dc-link', 'capacitor'],
  gate_driver_pcb: ['gate driver', 'control pcb'],
  isolated_gate_drivers: ['gate driver', 'control pcb'],
  hall_current_sensors: ['inverter cover', 'finned'],
  phase_current_sensors: ['inverter cover', 'finned'],
  centrifugal_pumps: ['coolant pump', 'centrifugal'],
  mixing_valve: ['hose', 'manifold', 'branch loop'],
  brazed_chiller: ['chiller', 'heat exchanger'],
  expansion_reservoir: ['reservoir', 'expansion'],
  scroll_compressor: ['scroll compressor'],
  ptc_heater_core: ['manifold valve', 'heat pump'],
  exv_manifold: ['manifold valve', 'heat pump'],
  cabin_blower: ['cooling fan', 'heat pump'],
  lt_radiator: ['radiator', 'louver'],
  ac_condenser: ['condenser', 'core', 'fin array'],
  pwm_puller_fan: ['cooling fan', 'shroud', 'brushless'],
  aero_shutters: ['condenser', 'shroud'],
  brake_discs: ['brake rotor', 'cross-drilled'],
  calipers_pads: ['caliper', 'nao'],
  epb_actuators: ['caliper', 'knuckle'],
  hydraulic_hoses: ['knuckle', 'upright'],
  strut_cartridges: ['coilover', 'damper'],
  helical_springs: ['coilover', 'spring'],
  control_arms: ['wishbone', 'a-arm', 'control arm', 'camber'],
  sway_bar: ['sway bar', 'drop link'],
  ev_tyre: ['tire', 'tyre', 'wheel', 'alloy', 'lug'],
  alloy_wheel: ['tire', 'tyre', 'wheel', 'alloy', 'lug'],
  wheel_bearing: ['wheel', 'hub', 'knuckle'],
  uhss_rocker_sills: ['safety cage', 'monocoque', 'boron'],
  front_crash_rails: ['crash beam', 'crush-can', 'front subframe'],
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

function matchesSubComponentQuery(meshSubName: string, query: string): boolean {
  if (!meshSubName || !query) return false
  const [rawId, rawLabel] = query.includes(':::') ? query.split(':::', 2) : [query, query]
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
  ownedTextures: THREE.Texture[],
  ownedMaterials: THREE.Material[],
): DimensionBadgeEntry {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 72
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'rgba(11, 13, 16, 0.94)'
    ctx.fillRect(2, 4, canvas.width - 4, canvas.height - 8)
    ctx.strokeStyle = accentHex
    ctx.lineWidth = 3
    ctx.strokeRect(2, 4, canvas.width - 4, canvas.height - 8)

    ctx.fillStyle = accentHex
    ctx.fillRect(2, 4, 10, canvas.height - 8)

    ctx.fillStyle = '#E6EDF3'
    ctx.font = '600 30px "JetBrains Mono", "Consolas", monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, canvas.width / 2 + 4, canvas.height / 2 + 1)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  ownedTextures.push(texture)

  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  ownedMaterials.push(mat)

  const sprite = new THREE.Sprite(mat)
  sprite.renderOrder = 25
  const aspect = canvas.width / canvas.height
  return { sprite, aspect }
}

/**
 * Isolated CAD macro metrology bench for inspecting a single EV component in detail.
 * Supports internal sub-assembly explode, local section clipping, live mechanical rotation,
 * directional flow shaders, and physics-driven thermal overlay tinting.
 */
export class PartInspectionBench {
  readonly group = new THREE.Group()

  private readonly turntableGroup = new THREE.Group()
  private readonly partHolderGroup = new THREE.Group()
  private readonly cadOverlayGroup = new THREE.Group()

  private activePartId: DesignPartId | null = null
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
  private clonedEdges: ClonedEdgeRecord[] = []
  private explodeRecords: ExplodeNodeRecord[] = []
  private spinRecords: SpinNodeRecord[] = []
  private badgeEntries: DimensionBadgeEntry[] = []

  private ownedGeometries: THREE.BufferGeometry[] = []
  private ownedMaterials: THREE.Material[] = []
  private ownedTextures: THREE.Texture[] = []

  private clipPlanes: THREE.Plane[] = []
  private highlightedQuery: string | null = null
  private targetInternalExplode = 0.0
  private displayedInternalExplode = 0.0

  constructor() {
    this.group.visible = false
    this.group.add(this.turntableGroup)
    this.group.add(this.partHolderGroup)
    this.group.add(this.cadOverlayGroup)
  }

  isActive(): boolean {
    return this.activePartId !== null
  }

  getActivePartId(): DesignPartId | null {
    return this.activePartId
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

  enter(partId: DesignPartId, rig: VehicleRig, aspect = 1.5, fovDeg = 42): BenchEnterResult {
    this.clear()
    this.activePartId = partId
    this.group.visible = true

    const binding = rig.parts[partId]
    const topEntries = binding.movableEntries.filter((e) => e.anchorMode !== 'sub_local')
    const visibleTop = topEntries.filter((e) => e.obj.visible)
    let chosenEntries = visibleTop.length > 0 ? visibleTop : topEntries

    if (SINGLE_SPECIMEN_MULTI_CORNER_PARTS.has(partId) && chosenEntries.length > 1) {
      chosenEntries = [chosenEntries[0]]
    }

    rig.root.updateMatrixWorld(true)
    const invRigRoot = rig.root.matrixWorld.clone().invert()
    const subNamesSet = new Set<string>()
    const topExplodeEntries: Array<{ cloned: THREE.Object3D; offset: THREE.Vector3 }> = []

    for (const entry of chosenEntries) {
      const cloned = this.normalizeEntryToRigRoot(entry.obj, entry.assembledPosition, rig, invRigRoot)
      this.normalizeCloneTree(cloned, subNamesSet)
      this.partHolderGroup.add(cloned)

      if (chosenEntries.length > 1) {
        const delta = entry.baseExplodedPosition.clone().sub(entry.baseAssembledPosition)
        topExplodeEntries.push({ cloned, offset: delta })
      }
    }

    // Companion under-cell serpentine cold plate for Battery Pack internal inspection
    if (partId === 'battery_pack') {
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

    // Companion helical gearset & gearbox shell for EDU (PMSM Motor) inspection
    if (partId === 'pmsm_motor') {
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
        // Keep gearbox housing, helical gears & differential cage while stripping wide CV half-shafts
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

    // Fan out multi-group parts (safety cage, ADAS suite, HV cable harness) cleanly
    if (topExplodeEntries.length > 1) {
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

    if (partId === 'hv_busbar_harness' && this.partHolderGroup.children.length > 0) {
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

    // Generic fallback radial/layered explode for single-body parts with multiple child meshes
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

    // Precompute exploded envelope & bottom clearance compensation so exploded layers never clip through turntable
    this.applyExplodePositions(1.0)
    this.partHolderGroup.updateMatrixWorld(true)
    const rawExplodedBox = this.computeTightHardwareBox(this.partHolderGroup)
    this.maxExplodeDropY = Math.max(0.0, this.assembledBounds.min.y - rawExplodedBox.min.y)
    this.partHolderGroup.position.y = this.baseHolderPos.y + this.maxExplodeDropY
    this.partHolderGroup.updateMatrixWorld(true)
    this.explodedBounds = this.computeTightHardwareBox(this.partHolderGroup)

    // Reset to assembled (0%) state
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

    this.buildMacroTurntable()
    this.buildCadWireframeAndDimensions(this.assembledBounds)

    const framing = this.getFramingPose('iso', aspect, fovDeg)
    return {
      info: {
        partId,
        partName: binding.name,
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
      dir.y += (i % 2 === 0 ? 0.02 : 0.06)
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
      } else if (obj !== rootObj && obj.userData.assembledPosition instanceof THREE.Vector3) {
        obj.position.copy(obj.userData.assembledPosition)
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

        const subName =
          typeof obj.userData.subComponentName === 'string' &&
          obj.userData.subComponentName.trim().length > 0
            ? obj.userData.subComponentName
            : typeof obj.userData.partName === 'string'
              ? obj.userData.partName
              : 'Component Assembly'
        subNamesSet.add(subName)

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
          this.ownedMaterials.push(stdClone)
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
          this.ownedMaterials.push(shClone)
        }

        this.clonedMeshes.push({
          mesh: obj,
          subComponentName: subName,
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
        })
      } else if (obj instanceof THREE.LineSegments) {
        obj.visible = true
        const subName =
          typeof obj.userData.subComponentName === 'string' &&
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
          this.ownedMaterials.push(edgeClone)
          this.clonedEdges.push({
            line: obj,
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
        const geomBox = obj instanceof THREE.InstancedMesh ? obj.boundingBox : obj.geometry.boundingBox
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

  private buildMacroTurntable(): void {
    const horizSpan = Math.max(this.boxSize.x, this.boxSize.z, 0.24)
    const radius = Math.max(horizSpan * 0.88, 0.24)
    const pedestalHeight = Math.min(Math.max(radius * 0.06, 0.016), 0.045)

    const platterGeom = new THREE.CylinderGeometry(radius, radius * 1.03, pedestalHeight, 72)
    this.ownedGeometries.push(platterGeom)
    const platterMat = new THREE.MeshStandardMaterial({
      color: 0x0e1218,
      metalness: 0.36,
      roughness: 0.72,
      envMapIntensity: 0.65,
    })
    this.ownedMaterials.push(platterMat)
    const platter = new THREE.Mesh(platterGeom, platterMat)
    platter.position.y = -pedestalHeight * 0.5 - 0.002
    platter.receiveShadow = true
    this.turntableGroup.add(platter)

    const deckGeom = new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, 0.003, 72)
    this.ownedGeometries.push(deckGeom)
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x131820,
      metalness: 0.24,
      roughness: 0.86,
      envMapIntensity: 0.35,
    })
    this.ownedMaterials.push(deckMat)
    const deck = new THREE.Mesh(deckGeom, deckMat)
    deck.position.y = -0.001
    deck.receiveShadow = true
    this.turntableGroup.add(deck)

    const contactTex = createBenchContactTexture()
    this.ownedTextures.push(contactTex)
    const contactGeom = new THREE.PlaneGeometry(this.boxSize.x * 1.38, this.boxSize.z * 1.38)
    contactGeom.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(contactGeom)
    const contactMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
    this.ownedMaterials.push(contactMat)
    const contactMesh = new THREE.Mesh(contactGeom, contactMat)
    contactMesh.position.y = 0.001
    this.turntableGroup.add(contactMesh)

    const ringSpecs = [
      { factor: 0.34, color: 0x334155, opacity: 0.35 },
      { factor: 0.66, color: 0x334155, opacity: 0.42 },
      { factor: 0.92, color: 0x38bdf8, opacity: 0.52 },
    ]
    const segments = 96
    for (const spec of ringSpecs) {
      const pts: THREE.Vector3[] = []
      const rr = radius * spec.factor
      for (let i = 0; i < segments; i++) {
        const a0 = (i / segments) * Math.PI * 2
        const a1 = ((i + 1) / segments) * Math.PI * 2
        pts.push(new THREE.Vector3(Math.cos(a0) * rr, 0.002, Math.sin(a0) * rr))
        pts.push(new THREE.Vector3(Math.cos(a1) * rr, 0.002, Math.sin(a1) * rr))
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts)
      this.ownedGeometries.push(g)
      const m = new THREE.LineBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: spec.opacity,
        depthWrite: false,
      })
      this.ownedMaterials.push(m)
      this.turntableGroup.add(new THREE.LineSegments(g, m))
    }

    const tickPts: THREE.Vector3[] = [
      new THREE.Vector3(-radius * 0.92, 0.0022, 0),
      new THREE.Vector3(radius * 0.92, 0.0022, 0),
      new THREE.Vector3(0, 0.0022, -radius * 0.92),
      new THREE.Vector3(0, 0.0022, radius * 0.92),
    ]
    for (let deg = 0; deg < 360; deg += 10) {
      const rad = THREE.MathUtils.degToRad(deg)
      const isMajor = deg % 90 === 0
      const isMed = deg % 30 === 0
      const inner = radius * (isMajor ? 0.84 : isMed ? 0.875 : 0.90)
      const outer = radius * 0.92
      tickPts.push(new THREE.Vector3(Math.cos(rad) * inner, 0.0022, Math.sin(rad) * inner))
      tickPts.push(new THREE.Vector3(Math.cos(rad) * outer, 0.0022, Math.sin(rad) * outer))
    }
    const tickGeom = new THREE.BufferGeometry().setFromPoints(tickPts)
    this.ownedGeometries.push(tickGeom)
    const tickMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
    this.ownedMaterials.push(tickMat)
    this.turntableGroup.add(new THREE.LineSegments(tickGeom, tickMat))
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
    this.ownedGeometries.push(edgesGeom)

    const boxEdgeMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    })
    this.ownedMaterials.push(boxEdgeMat)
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
    this.ownedGeometries.push(cornerGeom)
    const cornerMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
    this.ownedMaterials.push(cornerMat)
    this.cadOverlayGroup.add(new THREE.LineSegments(cornerGeom, cornerMat))

    const offset = Math.min(Math.max(maxDim * 0.13, 0.036), 0.21)
    const gap = Math.min(Math.max(maxDim * 0.02, 0.006), 0.02)
    const tick = Math.min(Math.max(offset * 0.16, 0.008), 0.026)

    const cyanMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
    const amberMat = new THREE.LineBasicMaterial({
      color: 0xe59a2b,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
    this.ownedMaterials.push(cyanMat, amberMat)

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
    this.ownedGeometries.push(lGeom)
    this.cadOverlayGroup.add(new THREE.LineSegments(lGeom, cyanMat))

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
    this.ownedGeometries.push(wGeom)
    this.cadOverlayGroup.add(new THREE.LineSegments(wGeom, cyanMat))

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
    this.ownedGeometries.push(hGeom)
    this.cadOverlayGroup.add(new THREE.LineSegments(hGeom, amberMat))

    const badgeL = createDimensionBadgeSprite(
      `L ${this.liveDimensionsMm.lengthMm} mm`,
      '#38BDF8',
      this.ownedTextures,
      this.ownedMaterials,
    )
    badgeL.sprite.position.set((minX + maxX) * 0.5, minY + tick * 1.15, lz + tick * 0.8)
    this.cadOverlayGroup.add(badgeL.sprite)

    const badgeW = createDimensionBadgeSprite(
      `W ${this.liveDimensionsMm.widthMm} mm`,
      '#38BDF8',
      this.ownedTextures,
      this.ownedMaterials,
    )
    badgeW.sprite.position.set(wx + tick * 0.8, minY + tick * 1.15, (minZ + maxZ) * 0.5)
    this.cadOverlayGroup.add(badgeW.sprite)

    const badgeH = createDimensionBadgeSprite(
      `H ${this.liveDimensionsMm.heightMm} mm`,
      '#E59A2B',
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

  setHighlightedSubComponent(query: string | null): void {
    const normalized = query && query.trim().length > 0 ? query.trim() : null
    if (normalized === this.highlightedQuery) return
    this.highlightedQuery = normalized

    if (normalized === null) {
      this.restoreAllMeshAppearances()
      return
    }

    const matchedFlags = this.clonedMeshes.map((rec) =>
      matchesSubComponentQuery(rec.subComponentName, normalized),
    )
    const matchCount = matchedFlags.filter(Boolean).length
    const isStrictSubset = matchCount > 0 && matchCount < this.clonedMeshes.length

    for (let i = 0; i < this.clonedMeshes.length; i++) {
      const rec = this.clonedMeshes[i]
      const matched = matchCount === 0 || matchedFlags[i]
      const mat = rec.clonedMat
      if (!mat) continue

      if (mat instanceof THREE.MeshStandardMaterial) {
        if (matched) {
          mat.color.setHex(rec.baseColorHex)
          mat.emissive.setHex(0x38bdf8)
          mat.emissiveIntensity = isStrictSubset ? 0.38 : 0.24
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
      if (!(edge.line.material instanceof THREE.LineBasicMaterial)) continue
      const matched =
        matchCount === 0 ||
        (edge.subComponentName.length > 0 &&
          matchesSubComponentQuery(edge.subComponentName, normalized))
      if (matched) {
        edge.line.material.color.setHex(0x38bdf8)
        edge.line.material.opacity = isStrictSubset ? 0.96 : 0.85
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

    // 2. Telemetry-driven rotational kinematics (rotor, helical gears, CV axles, brakes, wheels, fans)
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
    const isSubHighlighted = this.highlightedQuery !== null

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
    this.highlightedQuery = null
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
    this.ownedGeometries = []
    this.ownedMaterials = []
    this.ownedTextures = []
  }

  dispose(): void {
    this.clear()
  }
}
