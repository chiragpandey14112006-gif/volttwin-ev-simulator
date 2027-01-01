import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  type BodyStyle,
  type DesignCategoryId,
  type DesignPartId,
  isLegacyPartId,
  type PartBenchSceneInfo,
  type PartId,
  type PartStatus,
  type RoadSurfaceId,
  type TelemetryFrame,
  type VehicleProportions,
  type VehicleVisualArchitecture,
} from '../types/telemetry'
import {
  applySubtleThermalHeatmapTint,
  createCadGridMaterial,
} from './thermalShader'
import {
  type BenchCameraPreset,
  PartInspectionBench,
  type SectionAxis,
  type SectionPlaneBounds,
} from './PartInspectionBench'
import {
  type OpeningCalloutStage,
  type OpeningPhaseId,
  OpeningSequenceController,
  type OpeningSequenceEvaluation,
} from './openingSequence'
import {
  type ShowcaseCueId,
  ShowcaseReelController,
  type ShowcaseReelEvaluation,
  type ShowcaseReelUIState,
} from './showcaseReel'
import {
  applyProportionTransformToRig,
  ARCHETYPE_DEFAULT_ARCHITECTURES,
  ARCHETYPE_DEFAULT_PROPORTIONS,
  BASE_AXLE_HALF_X,
  BASE_CLEARANCE_MM,
  BASE_SHELL_HEIGHT_M,
  BASE_SHELL_LENGTH_M,
  BASE_SHELL_WIDTH_M,
  BASE_TRACK_WIDTH_MM,
  buildVehicleDigitalTwin,
  type DrivetrainLayout,
  NUM_BATTERY_MODULES,
  type ProportionTransform,
  resolveArchetypeForBodyStyle,
  resolveVisualArchitectureFromProportions,
  swapRigVisualArchitecture,
  type VehicleArchetypeId,
  type VehicleRig,
  WHEEL_RADIUS_M,
} from './vehicle'

export type CameraPreset =
  | 'iso'
  | 'front'
  | 'side'
  | 'top'
  | 'underbody'
  | 'battery'
  | 'drivetrain'
export type { SectionAxis }
export type CameraProjection = 'perspective' | 'orthographic'
export type ViewportDisplayMode = 'thermal' | 'health'

export interface SectionCutState {
  enabled: boolean
  axis: SectionAxis
  position: number
  flipped: boolean
}

export type SectionCutCoordCallback = (coordMm: number) => void
export type ModuleSelectCallback = (moduleId: number | null) => void
export type PartSelectCallback = (partId: PartId | null) => void
export type PartHoverCallback = (partId: PartId | null) => void
export type DesignPartSelectCallback = (partId: DesignPartId | null) => void
export type DesignPartHoverCallback = (partId: DesignPartId | null) => void
export type BodyArchetypeChangeCallback = (archetype: VehicleArchetypeId) => void

export interface OpeningSequenceStageUI extends OpeningCalloutStage {
  screenX: number
  screenY: number
  visible: boolean
}

export interface OpeningSequenceUIState {
  active: boolean
  completed: boolean
  phase: OpeningPhaseId
  phaseCode: string
  phaseLabel: string
  progress: number
  stage: OpeningSequenceStageUI | null
}

export type OpeningSequenceCallback = (state: OpeningSequenceUIState) => void
export type ShowcaseStateCallback = (state: ShowcaseReelUIState) => void
export type ShowcaseCueCallback = (cue: ShowcaseCueId) => void
export type { ShowcaseCueId, ShowcaseReelUIState }
export type BenchChangeCallback = (info: PartBenchSceneInfo | null) => void
export type BenchOpenRequestCallback = (partId: DesignPartId) => void
export type OpeningCalloutMoveCallback = (coords: {
  x: number
  y: number
  width: number
  height: number
  visible: boolean
}) => void
export interface CalloutCoords {
  x: number
  y: number
  width: number
  height: number
  partId: DesignPartId
  partName: string
  category: DesignCategoryId
  isLegacyPart: boolean
  isHovered: boolean
  isPinned: boolean
  moduleId: number | null
}
export type CalloutCoordsCallback = (coords: CalloutCoords | null) => void

export interface ViewportContextMenuRequest {
  partId: DesignPartId | null
  partName: string | null
  category: DesignCategoryId | null
  moduleId: number | null
  viewportX: number
  viewportY: number
  viewportWidth: number
  viewportHeight: number
  xRayEnabled: boolean
  inBenchMode: boolean
}
export type ViewportContextMenuCallback = (req: ViewportContextMenuRequest) => void

interface PickAnchorTarget {
  partId: DesignPartId
  moduleId: number | null
  obj: THREE.Object3D
  localPoint: THREE.Vector3
}

interface CameraRigPose {
  position: THREE.Vector3
  target: THREE.Vector3
}

export type BenchSubPartChangeCallback = (subPart: {
  subPartId: string
  subPartName: string
} | null) => void
export type SectionStateChangeCallback = (state: SectionCutState) => void

let activeViewportEngineInstance: ViewportEngine | null = null
function setActiveViewportEngine(instance: ViewportEngine | null): void {
  activeViewportEngineInstance = instance
}

export function getActiveViewportEngine(): ViewportEngine | null {
  return activeViewportEngineInstance
}

const CAMERA_PRESETS: Record<CameraPreset, CameraRigPose> = {
  iso: {
    position: new THREE.Vector3(4.35, 2.05, 4.05),
    target: new THREE.Vector3(0.0, 0.52, 0.0),
  },
  front: {
    position: new THREE.Vector3(5.35, 0.88, 0.0),
    target: new THREE.Vector3(0.0, 0.62, 0.0),
  },
  side: {
    position: new THREE.Vector3(0.0, 0.86, 5.65),
    target: new THREE.Vector3(0.0, 0.62, 0.0),
  },
  top: {
    position: new THREE.Vector3(0.001, 6.25, 0.001),
    target: new THREE.Vector3(0.0, 0.35, 0.0),
  },
  underbody: {
    position: new THREE.Vector3(2.35, -1.55, 2.85),
    target: new THREE.Vector3(0.0, 0.28, 0.0),
  },
  battery: {
    position: new THREE.Vector3(2.25, 2.1, 2.05),
    target: new THREE.Vector3(0.0, 0.27, 0.0),
  },
  drivetrain: {
    position: new THREE.Vector3(2.85, 1.2, 2.25),
    target: new THREE.Vector3(0.95, 0.42, 0.0),
  },
}

const HEALTH_COLORS_HEX: Record<PartStatus, number> = {
  NOMINAL: 0x38bdf8,
  ELEVATED: 0xf59e0b,
  DEGRADED: 0xea580c,
  CRITICAL: 0xef4444,
}

const HEALTH_SOLID_HEX: Record<PartStatus, number> = {
  NOMINAL: 0x3b4d5e,
  ELEVATED: 0x926015,
  DEGRADED: 0x9a3412,
  CRITICAL: 0x7f1d1d,
}

const SURFACE_GRID_TINT: Record<RoadSurfaceId, { color: number; mix: number }> = {
  dry_asphalt: { color: 0x4b5563, mix: 0.06 },
  wet_monsoon: { color: 0x3b6a8f, mix: 0.25 },
  gravel_rough: { color: 0x786248, mix: 0.2 },
  snow_ice: { color: 0x94a3b8, mix: 0.28 },
}

const CATEGORY_ALIASES: Record<string, DesignCategoryId> = {
  energy_charging: 'energy_charging',
  'energy & charging': 'energy_charging',
  powertrain_drive: 'powertrain_drive',
  'powertrain & drive': 'powertrain_drive',
  power_electronics: 'power_electronics',
  'power electronics & control': 'power_electronics',
  thermal_cabin: 'thermal_cabin',
  'thermal & cabin': 'thermal_cabin',
  chassis_brakes: 'chassis_brakes',
  'chassis, brakes & tyres': 'chassis_brakes',
  body_safety: 'body_safety',
  'body, safety & smart tech': 'body_safety',
}

const DEFAULT_PROPORTIONS: VehicleProportions = {
  body_style: 'compact_suv',
  body_archetype: 'compact_suv',
  length_mm: 4080,
  width_mm: 1811,
  height_mm: 1616,
  wheelbase_mm: 2580,
  track_width_mm: BASE_TRACK_WIDTH_MM,
  ground_clearance_mm: 190,
  roof_height_mm: 1616,
  front_fascia_style: 'split_drl_suv',
  wheel_spoke_style: 'aero_turbine_5',
  paint_finish_preset: 'cobalt_steel_metallic',
  aero_package: 'active_suv_cladding',
}

const RAIN_STREAK_COUNT = 110
const WIND_STREAM_COUNT = 42
const GIZMO_SIZE_PX = 84
const GIZMO_MARGIN_PX = 14
const SWAP_HIGHLIGHT_DURATION_S = 0.8
const FAULT_PULSE_DURATION_S = 2.0
const PERSPECTIVE_FOV_DEG = 40
const HOVER_RAYCAST_INTERVAL_MS = 28

function createStudioSoftboxEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const studioScene = new THREE.Scene()
  studioScene.background = new THREE.Color(0x0f1115)

  const disposables: Array<{ dispose: () => void }> = []
  const addPanel = (
    size: [number, number, number],
    pos: [number, number, number],
    colorHex: number,
    intensity: number,
  ) => {
    const geom = new THREE.BoxGeometry(size[0], size[1], size[2])
    const color = new THREE.Color(colorHex).multiplyScalar(intensity)
    const mat = new THREE.MeshBasicMaterial({ color })
    const mesh = new THREE.Mesh(geom, mat)
    mesh.position.set(pos[0], pos[1], pos[2])
    studioScene.add(mesh)
    disposables.push(geom, mat)
  }

  // Neutral matte automotive design-studio cyclorama
  const roomGeom = new THREE.BoxGeometry(26, 16, 26)
  const roomMat = new THREE.MeshStandardMaterial({
    color: 0x111317,
    roughness: 0.94,
    metalness: 0.06,
    side: THREE.BackSide,
  })
  const roomMesh = new THREE.Mesh(roomGeom, roomMat)
  roomMesh.position.y = 6.5
  studioScene.add(roomMesh)
  disposables.push(roomGeom, roomMat)

  // Matte studio floor bounce
  addPanel([22, 0.2, 22], [0, -0.35, 0], 0x16191f, 1.0)
  // Large diffused overhead softbox canopy (smooth metallic paint & glass reflections)
  addPanel([10.5, 0.14, 2.8], [0, 6.4, 0], 0xfbfcfe, 4.6)
  // Parallel overhead flank diffusers
  addPanel([9.2, 0.12, 0.9], [0, 5.6, 2.55], 0xe5e9f0, 3.0)
  addPanel([9.2, 0.12, 0.9], [0, 5.6, -2.55], 0xe5e9f0, 3.0)
  // Lateral horizontal light blades for body shoulder creases & wheel spokes
  addPanel([11.5, 0.85, 0.14], [0, 1.95, 6.8], 0xedf2f7, 2.8)
  addPanel([11.5, 0.85, 0.14], [0, 1.95, -6.8], 0xedf2f7, 2.8)
  // Neutral 5400K front key card
  addPanel([0.14, 3.2, 6.0], [7.6, 2.7, 0.4], 0xfcfaf4, 2.1)
  // Neutral-cool 6500K rear rim fill card (no neon cyan glow)
  addPanel([0.14, 2.8, 5.8], [-7.6, 2.5, -0.4], 0xdbe4ef, 1.9)

  const pmrem = new THREE.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const renderTarget = pmrem.fromScene(studioScene, 0.04)
  pmrem.dispose()
  for (const d of disposables) {
    d.dispose()
  }
  return renderTarget
}

function createGroundContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, 512, 256)

    // Soft underbody ambient occlusion ellipse
    ctx.save()
    ctx.translate(256, 128)
    ctx.scale(1.0, 0.48)
    const bodyGrad = ctx.createRadialGradient(0, 0, 28, 0, 0, 224)
    bodyGrad.addColorStop(0.0, 'rgba(2, 3, 6, 0.76)')
    bodyGrad.addColorStop(0.55, 'rgba(3, 5, 8, 0.46)')
    bodyGrad.addColorStop(1.0, 'rgba(3, 5, 8, 0.0)')
    ctx.fillStyle = bodyGrad
    ctx.beginPath()
    ctx.arc(0, 0, 224, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // Four dense tire contact occlusion patches beneath each wheel
    const wheelPatches: Array<[number, number]> = [
      [394, 42],
      [394, 214],
      [118, 42],
      [118, 214],
    ]
    for (const [wx, wy] of wheelPatches) {
      ctx.save()
      ctx.translate(wx, wy)
      ctx.scale(1.55, 0.74)
      const wGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, 34)
      wGrad.addColorStop(0.0, 'rgba(1, 2, 4, 0.92)')
      wGrad.addColorStop(0.58, 'rgba(2, 3, 5, 0.44)')
      wGrad.addColorStop(1.0, 'rgba(2, 3, 5, 0.0)')
      ctx.fillStyle = wGrad
      ctx.beginPath()
      ctx.arc(0, 0, 34, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function styleHeightFactorFor(style: BodyStyle): number {
  if (style === 'micro_suv') return 1.045
  if (style === 'midsize_suv') return 0.985
  return 1.0
}

function styleOffsetXFor(style: BodyStyle): number {
  if (style === 'micro_suv') return 0.03
  if (style === 'midsize_suv') return -0.02
  return 0.0
}

function isObjectChainVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj
  while (cur !== null) {
    if (!cur.visible) return false
    cur = cur.parent
  }
  return true
}

export class ViewportEngine {
  private container: HTMLElement | null = null
  private renderer: THREE.WebGLRenderer | null = null
  private scene: THREE.Scene
  private perspectiveCamera: THREE.PerspectiveCamera
  private orthographicCamera: THREE.OrthographicCamera
  private activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera
  private projectionMode: CameraProjection = 'perspective'
  private orthoBaseHalfHeight = 2.2
  private orthoTargetHalfHeight = 2.2
  private controls: OrbitControls | null = null
  private rig: VehicleRig
  private stageGroup = new THREE.Group()
  private bench = new PartInspectionBench()
  private gridMaterial: THREE.ShaderMaterial
  private studioEnvTarget: THREE.WebGLRenderTarget | null = null
  private contactShadowMesh: THREE.Mesh | null = null
  private contactShadowMaterial: THREE.MeshBasicMaterial | null = null
  private contactShadowTexture: THREE.CanvasTexture | null = null

  private rainLines!: THREE.LineSegments
  private rainPositions!: Float32Array
  private windLines!: THREE.LineSegments
  private windPositions!: Float32Array

  private gizmoScene: THREE.Scene
  private gizmoCamera: THREE.PerspectiveCamera

  private raycaster = new THREE.Raycaster()
  private pointerNdc = new THREE.Vector2()
  private pointerDownPos = new THREE.Vector2()
  private rightPointerDownPos = new THREE.Vector2()
  private pointerDirty = false
  private pendingPointerClientX = 0
  private pendingPointerClientY = 0
  private lastHoverRaycastMs = 0
  private isPointerInside = false
  private isOrbitDragging = false
  private domRectLeft = 0
  private domRectTop = 0
  private domRectWidth = 1
  private domRectHeight = 1
  private domRectDirty = true
  private hoveredModuleId: number | null = null
  private hoveredAnchor: PickAnchorTarget | null = null
  private pinnedAnchor: PickAnchorTarget | null = null
  private contextAnchor: PickAnchorTarget | null = null
  private spinningObjectSet = new Set<THREE.Object3D>()
  private tmpBox3 = new THREE.Box3()
  private tmpBoundingSphere = new THREE.Sphere()
  private tmpAnchorWorld = new THREE.Vector3()

  private resizeObserver: ResizeObserver | null = null
  private rafId: number | null = null
  private isPageHidden = false
  private lastFrameMs = 0
  private simClockS = 0
  private flowPhase = 0
  private coolantPhase = 0
  private chargingFlowPhase = 0

  private width = 1
  private height = 1
  private cachedPartIds: DesignPartId[] = []
  private visualsDirty = true
  private animatedPartIds: DesignPartId[] = []
  private hasAnimatedModulePulse = false
  private lastCalloutEmitKey = ''

  private targetTempsC = new Float32Array(NUM_BATTERY_MODULES).fill(25.0)
  private displayedTempsC = new Float32Array(NUM_BATTERY_MODULES).fill(25.0)
  private targetFaultIntensity = 0.0
  private displayedFaultIntensity = 0.0
  private targetSpeedMps = 0.0
  private displayedSpeedMps = 0.0
  private targetMotorRpm = 0.0
  private displayedMotorRpm = 0.0
  private roadMotionEnabled = true
  private roadBlendValue = 1.0
  private roadScrollDistanceM = 0.0
  private targetGradePct = 0.0
  private targetLongitudinalBiasRad = 0.0
  private displayedChassisPitchRad = 0.0
  private displayedSquatBiasM = 0.0
  private targetFlowPowerKw = 0.0
  private displayedFlowPowerKw = 0.0
  private targetIsRegen = false
  private targetIsCharging = false
  private targetChargingPowerKw = 0.0
  private displayedChargingPowerKw = 0.0
  private targetChargingThrottled = false
  private targetPumpDutyPct = 25.0
  private targetBrakeTempC = 25.0
  private displayedBrakeTempC = 25.0
  private targetMotorTempC = 25.0
  private displayedMotorTempC = 25.0
  private targetGearboxTempC = 25.0
  private displayedGearboxTempC = 25.0
  private targetRoadRoughness = 0.12
  private targetPrecipitationMmh = 0.0
  private targetWindSpeedKmh = 0.0
  private targetWindHeadingDeg = 0.0

  private partStatuses: Partial<Record<DesignPartId, PartStatus>> = {}
  private partStress: Partial<Record<DesignPartId, number>> = {}
  private partSpecs: Partial<Record<DesignPartId, string>> = {}
  private displayMode: ViewportDisplayMode = 'thermal'
  private thermalOverlayEnabled = true

  private sectionClipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 10000)
  private sectionCutState: SectionCutState = {
    enabled: false,
    axis: 'x',
    position: 0.5,
    flipped: false,
  }
  private sectionReticleGroup = new THREE.Group()
  private sectionReticleQuadMat: THREE.MeshBasicMaterial | null = null
  private sectionReticleLineMat: THREE.LineBasicMaterial | null = null
  private lastSectionCoordMm: number | null = null
  private sectionCoordCallbacks = new Set<SectionCutCoordCallback>()

  private targetExplodeFactor = 0.0
  private displayedExplodeFactor = 0.0
  private displayedShellFactor = 0.0
  private displayedPartExplode: Partial<Record<DesignPartId, number>> = {}
  private hasResidualSequenceExplode = false
  private tmpLerpVec = new THREE.Vector3()
  private tmpProjectVec = new THREE.Vector3()

  private openingSequence = new OpeningSequenceController()
  private sequenceHighlightSet = new Set<DesignPartId>()
  private sequenceCallbacks = new Set<OpeningSequenceCallback>()
  private sequenceCalloutMoveCallbacks = new Set<OpeningCalloutMoveCallback>()
  private lastSeqEmitKey = ''
  private lastSeqCalloutMoveKey = ''

  private showcaseReel = new ShowcaseReelController()
  private showcaseStateCallbacks = new Set<ShowcaseStateCallback>()
  private showcaseCueCallbacks = new Set<ShowcaseCueCallback>()
  private lastShowcaseEmitKey = ''
  private showcaseHadSectionCut = false

  private selectedModuleId: number | null = null
  private selectedPartId: DesignPartId | null = 'battery_pack'
  private calloutPinnedPartId: DesignPartId | null = null
  private hoveredPartId: DesignPartId | null = null
  private externalHoveredPartId: DesignPartId | null = null
  private calloutHoverLocked = false
  private isolatedPartId: DesignPartId | null = null
  private benchPartId: DesignPartId | null = null
  private savedVehicleCameraPose: {
    position: THREE.Vector3
    target: THREE.Vector3
    orthoHalfHeight: number
    minDistance: number
    maxDistance: number
  } | null = null
  private xRayOpacity = 0.18

  // Design Studio v2 visual states
  private targetProportions: VehicleProportions = { ...DEFAULT_PROPORTIONS }
  private displayedLengthMm = DEFAULT_PROPORTIONS.length_mm
  private displayedWidthMm = DEFAULT_PROPORTIONS.width_mm
  private displayedHeightMm = DEFAULT_PROPORTIONS.height_mm
  private displayedWheelbaseMm = DEFAULT_PROPORTIONS.wheelbase_mm
  private displayedTrackWidthMm = DEFAULT_PROPORTIONS.track_width_mm ?? BASE_TRACK_WIDTH_MM
  private displayedClearanceMm = DEFAULT_PROPORTIONS.ground_clearance_mm
  private displayedStyleHeightFactor = 1.0
  private displayedStyleOffsetX = 0.0
  private proportionsDirty = false

  private designAutoFocus = false
  private designSpecOverrides: Partial<Record<DesignPartId, string>> | null = null
  private swapHighlightPartId: DesignPartId | null = null
  private swapHighlightRemainingS = 0.0
  private swapInsertWasActive = false
  private shellInsertRemainingS = 0.0
  private shellInsertWasActive = false
  private faultPulsePartId: DesignPartId | null = null
  private faultPulseRemainingS = 0.0
  private focusedCategory: DesignCategoryId | null = null

  private cogMarkerGroup = new THREE.Group()
  private cogPlumbLine: THREE.Line | null = null
  private cogGroundRing: THREE.Mesh | null = null
  private cogTargetPos = new THREE.Vector3(0, 0.49, 0)
  private cogCurrentPos = new THREE.Vector3(0, 0.49, 0)
  private cogVisible = false
  private shellVisible = true
  private partVisibilityOverrides = new Map<DesignPartId, boolean>()
  private drivetrainLayoutOverride: DrivetrainLayout | null = null

  private moduleSelectCallbacks = new Set<ModuleSelectCallback>()
  private partSelectCallbacks = new Set<PartSelectCallback>()
  private partHoverCallbacks = new Set<PartHoverCallback>()
  private designPartSelectCallbacks = new Set<DesignPartSelectCallback>()
  private designPartHoverCallbacks = new Set<DesignPartHoverCallback>()
  private calloutCallbacks = new Set<CalloutCoordsCallback>()
  private bodyArchetypeCallbacks = new Set<BodyArchetypeChangeCallback>()
  private benchChangeCallbacks = new Set<BenchChangeCallback>()
  private benchOpenRequestCallbacks = new Set<BenchOpenRequestCallback>()
  private benchSubPartChangeCallbacks = new Set<BenchSubPartChangeCallback>()
  private sectionStateChangeCallbacks = new Set<SectionStateChangeCallback>()
  private contextMenuCallbacks = new Set<ViewportContextMenuCallback>()

  private cameraLerpActive = false
  private autoOrbitEnabled = false
  private cameraTargetPos = CAMERA_PRESETS.iso.position.clone()
  private controlsTargetGoal = CAMERA_PRESETS.iso.target.clone()

  private readonly onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e)
  private readonly onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e)
  private readonly onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e)
  private readonly onPointerEnterBound = () => {
    this.isPointerInside = true
    this.domRectDirty = true
  }
  private readonly onPointerLeaveBound = () => {
    this.isPointerInside = false
    this.handlePointerLeave()
  }
  private readonly onDblClickBound = (e: MouseEvent) => this.handleDblClick(e)
  private readonly onContextMenuBound = (e: MouseEvent) => this.handleContextMenu(e)
  private readonly onVisibilityChangeBound = () => this.handleVisibilityChange()
  private readonly onContextLostBound = (e: Event) => {
    e.preventDefault()
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
  }
  private readonly onContextRestoredBound = () => {
    if (!this.renderer) return
    this.studioEnvTarget?.dispose()
    this.studioEnvTarget = createStudioSoftboxEnvironment(this.renderer)
    this.scene.environment = this.studioEnvTarget.texture
    this.visualsDirty = true
    if (!this.isPageHidden && this.rafId === null) {
      this.lastFrameMs = performance.now()
      this.rafId = requestAnimationFrame(this.tickBound)
    }
  }
  private readonly tickBound = (nowMs: number) => this.handleAnimationFrame(nowMs)

  constructor() {
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x101216)
    this.scene.environmentIntensity = 1.08
    setActiveViewportEngine(this)

    this.perspectiveCamera = new THREE.PerspectiveCamera(PERSPECTIVE_FOV_DEG, 16 / 9, 0.1, 100)
    this.perspectiveCamera.position.copy(CAMERA_PRESETS.iso.position)

    const initDist = CAMERA_PRESETS.iso.position.distanceTo(CAMERA_PRESETS.iso.target)
    this.orthoBaseHalfHeight =
      Math.tan(THREE.MathUtils.degToRad(PERSPECTIVE_FOV_DEG * 0.5)) * initDist
    this.orthoTargetHalfHeight = this.orthoBaseHalfHeight
    const initHalfW = this.orthoBaseHalfHeight * (16 / 9)
    this.orthographicCamera = new THREE.OrthographicCamera(
      -initHalfW,
      initHalfW,
      this.orthoBaseHalfHeight,
      -this.orthoBaseHalfHeight,
      -25,
      100,
    )
    this.orthographicCamera.position.copy(CAMERA_PRESETS.iso.position)
    this.activeCamera = this.perspectiveCamera

    this.gizmoScene = new THREE.Scene()
    this.gizmoCamera = new THREE.PerspectiveCamera(35, 1, 0.1, 20)

    this.setupLighting()
    this.gridMaterial = createCadGridMaterial()
    this.scene.add(this.stageGroup)
    this.scene.add(this.bench.group)
    this.setupFloorGrid()
    this.setupSectionReticle()
    this.setupOrientationGizmo()
    this.setupEnvironmentCues()

    this.rig = buildVehicleDigitalTwin()
    const shellMeshSet = new Set<THREE.Object3D>()
    for (const grp of this.rig.shellGroups) {
      grp.traverse((obj) => shellMeshSet.add(obj))
    }
    this.rig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !shellMeshSet.has(obj)) {
        const mat = obj.material
        if (
          mat instanceof THREE.MeshStandardMaterial &&
          !mat.transparent &&
          obj.userData.partId !== 'hv_busbar_harness'
        ) {
          obj.castShadow = true
          obj.receiveShadow = true
        }
      }
    })
    this.applySectionClipToRig()
    this.bench.setClippingPlanes([this.sectionClipPlane])
    this.cachedPartIds = Object.keys(this.rig.parts) as DesignPartId[]
    this.rebuildSpinningObjectSet()
    this.setupCoGMarker()
    this.scene.add(this.rig.root)
    this.visualsDirty = true
    this.refreshPartVisuals()
  }

  private setupCoGMarker(): void {
    const coreGeom = new THREE.SphereGeometry(0.056, 18, 12)
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xe59a2b,
      depthTest: false,
      transparent: true,
      opacity: 0.96,
    })
    const coreMesh = new THREE.Mesh(coreGeom, coreMat)
    coreMesh.renderOrder = 27
    this.cogMarkerGroup.add(coreMesh)

    const bandGeom = new THREE.TorusGeometry(0.092, 0.0055, 8, 36)
    const bandCyanMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      depthTest: false,
      transparent: true,
      opacity: 0.9,
    })
    const ringXY = new THREE.Mesh(bandGeom, bandCyanMat)
    ringXY.renderOrder = 26
    this.cogMarkerGroup.add(ringXY)

    const ringXZ = new THREE.Mesh(bandGeom.clone(), bandCyanMat)
    ringXZ.rotation.x = Math.PI * 0.5
    ringXZ.renderOrder = 26
    this.cogMarkerGroup.add(ringXZ)

    const ringYZ = new THREE.Mesh(
      bandGeom.clone(),
      new THREE.MeshBasicMaterial({
        color: 0xe59a2b,
        depthTest: false,
        transparent: true,
        opacity: 0.85,
      }),
    )
    ringYZ.rotation.y = Math.PI * 0.5
    ringYZ.renderOrder = 26
    this.cogMarkerGroup.add(ringYZ)

    const axisSpecs: Array<[number, number, number, number]> = [
      [0.22, 0, 0, 0xef4444],
      [0, 0.22, 0, 0x10b981],
      [0, 0, 0.22, 0x38bdf8],
    ]
    for (const [ax, ay, az, hex] of axisSpecs) {
      const axisGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-ax, -ay, -az),
        new THREE.Vector3(ax, ay, az),
      ])
      const axisLine = new THREE.Line(
        axisGeom,
        new THREE.LineBasicMaterial({
          color: hex,
          depthTest: false,
          transparent: true,
          opacity: 0.9,
        }),
      )
      axisLine.renderOrder = 27
      this.cogMarkerGroup.add(axisLine)
    }

    const plumbGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.005, 0),
      new THREE.Vector3(0, 0.49, 0),
    ])
    this.cogPlumbLine = new THREE.Line(
      plumbGeom,
      new THREE.LineBasicMaterial({
        color: 0xe59a2b,
        depthTest: false,
        transparent: true,
        opacity: 0.65,
      }),
    )
    this.cogPlumbLine.renderOrder = 25

    const floorRingGeom = new THREE.RingGeometry(0.085, 0.12, 28)
    floorRingGeom.rotateX(-Math.PI * 0.5)
    this.cogGroundRing = new THREE.Mesh(
      floorRingGeom,
      new THREE.MeshBasicMaterial({
        color: 0xe59a2b,
        side: THREE.DoubleSide,
        depthTest: false,
        transparent: true,
        opacity: 0.72,
      }),
    )
    this.cogGroundRing.renderOrder = 25

    this.cogMarkerGroup.visible = false
    this.cogPlumbLine.visible = false
    this.cogGroundRing.visible = false
    this.rig.root.add(this.cogMarkerGroup)
    this.rig.root.add(this.cogPlumbLine)
    this.rig.root.add(this.cogGroundRing)
  }

  private applyInsertOffset(
    entry: { assembledPosition: THREE.Vector3; explodedPosition: THREE.Vector3 },
    insertFactor: number,
    fallbackY: number,
  ): void {
    const dx = entry.explodedPosition.x - entry.assembledPosition.x
    const dy = entry.explodedPosition.y - entry.assembledPosition.y
    const dz = entry.explodedPosition.z - entry.assembledPosition.z
    if (dx * dx + dy * dy + dz * dz > 1e-4) {
      this.tmpLerpVec.x += dx * insertFactor
      this.tmpLerpVec.y += dy * insertFactor
      this.tmpLerpVec.z += dz * insertFactor
    } else {
      this.tmpLerpVec.y += fallbackY * insertFactor
    }
  }

  private getEffectivePartSpec(partId: DesignPartId): string | undefined {
    return this.designSpecOverrides?.[partId] ?? this.partSpecs[partId]
  }

  private rebuildSpinningObjectSet(): void {
    this.spinningObjectSet.clear()
    for (const grp of this.rig.wheelSpinGroups) {
      this.spinningObjectSet.add(grp)
    }
    for (const spin of this.rig.specHooks.eduSpinBindings) {
      this.spinningObjectSet.add(spin.obj)
    }
    for (const rotor of this.rig.specHooks.radiatorFanRotors) {
      this.spinningObjectSet.add(rotor)
    }
  }

  private setupSectionReticle(): void {
    const planeGeom = new THREE.PlaneGeometry(1, 1)
    this.sectionReticleQuadMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.04,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const quad = new THREE.Mesh(planeGeom, this.sectionReticleQuadMat)
    quad.renderOrder = 14
    this.sectionReticleGroup.add(quad)

    const borderGeom = new THREE.EdgesGeometry(planeGeom)
    this.sectionReticleLineMat = new THREE.LineBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
    const border = new THREE.LineSegments(borderGeom, this.sectionReticleLineMat)
    border.renderOrder = 15
    this.sectionReticleGroup.add(border)

    this.sectionReticleGroup.visible = false
    this.scene.add(this.sectionReticleGroup)
  }

  private applySectionClipToRig(): void {
    const planes = [this.sectionClipPlane]
    this.rig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        if (Array.isArray(obj.material)) {
          for (const mat of obj.material) {
            mat.clippingPlanes = planes
            mat.clipShadows = true
          }
        } else if (obj.material) {
          obj.material.clippingPlanes = planes
          obj.material.clipShadows = true
        }
      }
    })
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xe2e7ee, 0x101317, 0.48)
    this.scene.add(hemi)

    // Soft overhead key softbox
    const keyLight = new THREE.DirectionalLight(0xfdfcfb, 2.15)
    keyLight.position.set(5.4, 8.6, 4.6)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(2048, 2048)
    keyLight.shadow.camera.left = -3.4
    keyLight.shadow.camera.right = 3.4
    keyLight.shadow.camera.top = 3.4
    keyLight.shadow.camera.bottom = -3.4
    keyLight.shadow.camera.near = 1.0
    keyLight.shadow.camera.far = 20.0
    keyLight.shadow.bias = -0.0004
    keyLight.shadow.normalBias = 0.02
    keyLight.shadow.radius = 4.0
    this.scene.add(keyLight)

    // Subtle neutral rim fill
    const rimLight = new THREE.DirectionalLight(0xdce4ee, 0.95)
    rimLight.position.set(-6.2, 4.2, -5.0)
    this.scene.add(rimLight)

    // Broad studio side fill
    const fillLight = new THREE.DirectionalLight(0xf4f1ea, 0.56)
    fillLight.position.set(-3.6, 2.4, 5.6)
    this.scene.add(fillLight)

    const underFill = new THREE.DirectionalLight(0x475569, 0.38)
    underFill.position.set(0.0, -3.2, 1.2)
    this.scene.add(underFill)
  }

  private setupFloorGrid(): void {
    // Matte automotive design-studio turntable base disc
    const turntableGeom = new THREE.CircleGeometry(14, 72)
    turntableGeom.rotateX(-Math.PI / 2)
    const turntableMat = new THREE.MeshStandardMaterial({
      color: 0x101216,
      roughness: 0.95,
      metalness: 0.03,
      envMapIntensity: 0.2,
    })
    const turntableMesh = new THREE.Mesh(turntableGeom, turntableMat)
    turntableMesh.position.y = -0.003
    turntableMesh.receiveShadow = true
    this.stageGroup.add(turntableMesh)

    // Real-time directional shadow catcher
    const shadowGeom = new THREE.PlaneGeometry(14, 14)
    shadowGeom.rotateX(-Math.PI / 2)
    const shadowMat = new THREE.ShadowMaterial({
      color: 0x020306,
      opacity: 0.56,
    })
    const shadowMesh = new THREE.Mesh(shadowGeom, shadowMat)
    shadowMesh.position.y = -0.002
    shadowMesh.receiveShadow = true
    this.stageGroup.add(shadowMesh)

    // Soft ground contact occlusion under vehicle footprint & tire patches
    this.contactShadowTexture = createGroundContactShadowTexture()
    this.contactShadowMaterial = new THREE.MeshBasicMaterial({
      map: this.contactShadowTexture,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
    const contactGeom = new THREE.PlaneGeometry(4.65, 2.3)
    contactGeom.rotateX(-Math.PI / 2)
    this.contactShadowMesh = new THREE.Mesh(contactGeom, this.contactShadowMaterial)
    this.contactShadowMesh.position.y = 0.0005
    this.stageGroup.add(this.contactShadowMesh)

    // Calibrated 1m / 0.5m CAD turntable grid overlay
    const gridGeom = new THREE.PlaneGeometry(24, 24)
    gridGeom.rotateX(-Math.PI / 2)
    const gridMesh = new THREE.Mesh(gridGeom, this.gridMaterial)
    gridMesh.position.y = 0.002
    this.stageGroup.add(gridMesh)
  }

  private setupOrientationGizmo(): void {
    const originBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.16, 0.16),
      new THREE.MeshBasicMaterial({ color: 0x222933 }),
    )
    this.gizmoScene.add(originBox)

    const axisSpecs: Array<{ dir: THREE.Vector3; color: number }> = [
      { dir: new THREE.Vector3(1, 0, 0), color: 0xef4444 },
      { dir: new THREE.Vector3(0, 1, 0), color: 0x10b981 },
      { dir: new THREE.Vector3(0, 0, 1), color: 0x38bdf8 },
    ]

    for (const spec of axisSpecs) {
      const arrow = new THREE.ArrowHelper(spec.dir, new THREE.Vector3(0, 0, 0), 0.9, spec.color, 0.22, 0.12)
      this.gizmoScene.add(arrow)
    }
  }

  private setupEnvironmentCues(): void {
    this.rainPositions = new Float32Array(RAIN_STREAK_COUNT * 6)
    for (let i = 0; i < RAIN_STREAK_COUNT; i++) {
      const rx = (((i * 73) % 100) / 100 - 0.5) * 7.5
      const rz = (((i * 41) % 100) / 100 - 0.5) * 5.0
      const ry = ((i * 29) % 100) / 100 * 3.4 + 0.1
      const idx = i * 6
      this.rainPositions[idx] = rx
      this.rainPositions[idx + 1] = ry
      this.rainPositions[idx + 2] = rz
      this.rainPositions[idx + 3] = rx - 0.03
      this.rainPositions[idx + 4] = ry - 0.24
      this.rainPositions[idx + 5] = rz
    }
    const rainGeom = new THREE.BufferGeometry()
    rainGeom.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3))
    this.rainLines = new THREE.LineSegments(
      rainGeom,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, depthWrite: false }),
    )
    this.rainLines.visible = false
    this.scene.add(this.rainLines)

    this.windPositions = new Float32Array(WIND_STREAM_COUNT * 6)
    for (let i = 0; i < WIND_STREAM_COUNT; i++) {
      const wx = (((i * 61) % 100) / 100 - 0.5) * 7.5
      const wy = (((i * 37) % 100) / 100) * 1.45 + 0.25
      const wz = (((i * 89) % 100) / 100 - 0.5) * 3.4
      const idx = i * 6
      this.windPositions[idx] = wx
      this.windPositions[idx + 1] = wy
      this.windPositions[idx + 2] = wz
      this.windPositions[idx + 3] = wx - 0.55
      this.windPositions[idx + 4] = wy
      this.windPositions[idx + 5] = wz
    }
    const windGeom = new THREE.BufferGeometry()
    windGeom.setAttribute('position', new THREE.BufferAttribute(this.windPositions, 3))
    this.windLines = new THREE.LineSegments(
      windGeom,
      new THREE.LineBasicMaterial({ color: 0x8b949e, transparent: true, opacity: 0.24, depthWrite: false }),
    )
    this.windLines.visible = false
    this.scene.add(this.windLines)
  }

  mount(container: HTMLElement): void {
    if (this.container !== null) {
      this.dispose()
    }
    this.container = container

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.06
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.localClippingEnabled = true
    renderer.setClearColor(0x101216, 1)
    renderer.autoClear = false

    this.studioEnvTarget?.dispose()
    this.studioEnvTarget = createStudioSoftboxEnvironment(renderer)
    this.scene.environment = this.studioEnvTarget.texture

    const rect = container.getBoundingClientRect()
    this.width = Math.max(1, Math.floor(rect.width))
    this.height = Math.max(1, Math.floor(rect.height))
    this.domRectLeft = rect.left
    this.domRectTop = rect.top
    this.domRectWidth = Math.max(1, rect.width)
    this.domRectHeight = Math.max(1, rect.height)
    this.domRectDirty = false
    renderer.setSize(this.width, this.height)
    this.updateCameraProjections()

    container.appendChild(renderer.domElement)
    this.renderer = renderer

    const controls = new OrbitControls(this.activeCamera, renderer.domElement)
    controls.target.copy(CAMERA_PRESETS.iso.target)
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.rotateSpeed = 0.7
    controls.zoomSpeed = 0.9
    controls.panSpeed = 0.72
    controls.minDistance = 0.85
    controls.maxDistance = 16.0
    controls.minZoom = 0.35
    controls.maxZoom = 4.5
    controls.minPolarAngle = 0.005
    controls.maxPolarAngle = Math.PI * 0.88
    controls.addEventListener('start', () => {
      this.cameraLerpActive = false
      if (this.openingSequence.isActive()) {
        this.cancelOpeningSequence(false)
      }
      if (this.isOrbitDragging) {
        renderer.domElement.style.cursor = 'grabbing'
      }
    })
    controls.addEventListener('end', () => {
      this.isOrbitDragging = false
      if (this.isPointerInside && this.benchPartId === null) {
        this.pointerDirty = true
        this.lastHoverRaycastMs = 0
        this.updateHoverFromPointer(performance.now())
      } else {
        renderer.domElement.style.cursor = 'grab'
      }
    })
    controls.update()
    this.controls = controls

    this.startOpeningSequenceInternal(false)

    renderer.domElement.style.cursor = 'grab'
    renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound)
    renderer.domElement.addEventListener('pointerup', this.onPointerUpBound)
    renderer.domElement.addEventListener('pointermove', this.onPointerMoveBound)
    renderer.domElement.addEventListener('pointerenter', this.onPointerEnterBound)
    renderer.domElement.addEventListener('pointerleave', this.onPointerLeaveBound)
    renderer.domElement.addEventListener('dblclick', this.onDblClickBound)
    renderer.domElement.addEventListener('contextmenu', this.onContextMenuBound)
    renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound)
    renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound)
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound)

    renderer.compile(this.scene, this.activeCamera)

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      this.domRectDirty = true
      const nextW = Math.max(1, Math.floor(entry.contentRect.width))
      const nextH = Math.max(1, Math.floor(entry.contentRect.height))
      if (nextW === this.width && nextH === this.height) return
      this.width = nextW
      this.height = nextH
      this.updateCameraProjections()
      this.renderer?.setSize(nextW, nextH)
    })
    this.resizeObserver.observe(container)

    this.isPageHidden = document.visibilityState === 'hidden'
    if (!this.isPageHidden) {
      this.lastFrameMs = performance.now()
      this.rafId = requestAnimationFrame(this.tickBound)
    }
  }

  private handleAnimationFrame(nowMs: number): void {
    if (this.isPageHidden || this.renderer === null) {
      this.rafId = null
      return
    }
    this.rafId = requestAnimationFrame(this.tickBound)
    const dt = Math.min(Math.max((nowMs - this.lastFrameMs) / 1000, 0.001), 0.05)
    this.lastFrameMs = nowMs
    this.renderFrame(dt)
  }

  private handleVisibilityChange(): void {
    const hidden = document.visibilityState === 'hidden'
    this.isPageHidden = hidden
    if (hidden) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId)
        this.rafId = null
      }
    } else if (this.renderer !== null && this.rafId === null) {
      this.lastFrameMs = performance.now()
      this.rafId = requestAnimationFrame(this.tickBound)
    }
  }

  updateTelemetry(frame: TelemetryFrame): void {
    const count = Math.min(frame.modules.length, NUM_BATTERY_MODULES)
    for (let i = 0; i < count; i++) {
      const mod = frame.modules[i]
      if (mod !== undefined && mod.id >= 0 && mod.id < NUM_BATTERY_MODULES) {
        this.targetTempsC[mod.id] = mod.temp_c
      }
    }

    const activeParts =
      frame.all_parts && frame.all_parts.length > 0 ? frame.all_parts : frame.parts
    for (const part of activeParts) {
      this.partStatuses[part.part_id] = part.status
      this.partStress[part.part_id] = part.stress_pct / 100.0
      this.partSpecs[part.part_id] = part.active_spec

      if (part.part_id === 'cooling_loop') {
        const duty = part.metrics.pump_duty_pct
        this.targetPumpDutyPct = typeof duty === 'number' ? duty : 25.0
      } else if (part.part_id === 'brake_system') {
        this.targetBrakeTempC = part.temp_c
      } else if (part.part_id === 'pmsm_motor') {
        this.targetMotorTempC = part.temp_c
      } else if (part.part_id === 'reduction_gearbox') {
        this.targetGearboxTempC = part.temp_c
      } else if (part.part_id === 'suspension_struts') {
        const rough = part.metrics.road_roughness
        this.targetRoadRoughness = typeof rough === 'number' ? rough : 0.12
      }
    }

    this.syncSpecVisuals()
    this.visualsDirty = true

    const tintSpec = SURFACE_GRID_TINT[frame.environment.road_surface]
    if (this.gridMaterial.uniforms.uSurfaceTint) {
      (this.gridMaterial.uniforms.uSurfaceTint.value as THREE.Color).setHex(tintSpec.color)
    }
    if (this.gridMaterial.uniforms.uTintMix) {
      this.gridMaterial.uniforms.uTintMix.value = tintSpec.mix
    }

    this.targetPrecipitationMmh = frame.environment.precipitation_mmh
    this.targetWindSpeedKmh = frame.environment.wind_speed_kmh
    this.targetWindHeadingDeg = frame.environment.wind_heading_deg

    this.targetFaultIntensity = Math.min(
      1.0,
      Math.max(frame.thermal_risk_score, frame.active_faults.length > 0 ? 0.65 : 0.0),
    )
    this.targetSpeedMps = frame.speed_kmh / 3.6
    this.targetMotorRpm = Math.abs(frame.motor_rpm)
    this.targetGradePct = Math.min(Math.max(frame.grade_pct, -18.0), 18.0)
    const netDriveKw =
      frame.regen_power_kw > 0.1 ? -frame.regen_power_kw : frame.motor_power_kw
    this.targetLongitudinalBiasRad = frame.charging.is_charging
      ? 0.0
      : Math.min(Math.max(netDriveKw * 0.0002, -0.02), 0.02)

    if (frame.regen_power_kw > 0.15) {
      this.targetIsRegen = true
      this.targetFlowPowerKw = frame.regen_power_kw
    } else {
      this.targetIsRegen = false
      this.targetFlowPowerKw = Math.abs(frame.motor_power_kw)
    }

    const prevCharging = this.targetIsCharging
    const prevThrottled = this.targetChargingThrottled
    this.targetIsCharging = frame.charging.is_charging
    this.targetChargingPowerKw = frame.charging.is_charging
      ? Math.max(frame.charging.grid_power_kw, 0.0)
      : 0.0
    this.targetChargingThrottled =
      frame.charging.is_charging && frame.charging.thermal_throttling
    if (prevCharging !== this.targetIsCharging || prevThrottled !== this.targetChargingThrottled) {
      this.visualsDirty = true
    }

    const packPart = activeParts.find((p) => p.part_id === 'battery_pack')
    const eduPart = activeParts.find((p) => p.part_id === 'pmsm_motor')
    const invPart = activeParts.find((p) => p.part_id === 'traction_inverter')
    const layoutTag = this.rig.specHooks.drivetrainLayout.toUpperCase()
    this.openingSequence.setSpecOverrides({
      packSpec: packPart
        ? `${frame.pack_voltage_v.toFixed(0)}V HV · ${packPart.active_spec.toUpperCase()} · 16-Mod Liquid`
        : undefined,
      eduSpec: eduPart
        ? `${frame.motor_power_kw.toFixed(0)} kW PMSM · ${layoutTag} · Helical Diff`
        : undefined,
      inverterSpec: invPart
        ? `${invPart.active_spec.toUpperCase()} · 6-Pack Half-Bridge · 400V Bus`
        : undefined,
    })
  }

  private syncSpecVisuals(): void {
    const hooks = this.rig.specHooks

    const brakeSpec = this.getEffectivePartSpec('brake_system') ?? 'cast_iron'
    if (brakeSpec === 'carbon_ceramic' || brakeSpec === 'brakes_all_disc') {
      hooks.brakeRotorMat.userData.baseColorHex = 0x1f242d
      hooks.brakeRotorMat.color.setHex(0x1f242d)
      hooks.brakeRotorMat.metalness = 0.35
      hooks.brakeRotorMat.roughness = 0.72
      hooks.brakeRotorMat.userData.baseRoughness = 0.72
      hooks.brakeCaliperMat.userData.baseColorHex =
        brakeSpec === 'carbon_ceramic' ? 0xb45309 : 0xd97706
      hooks.brakeCaliperMat.color.setHex(
        brakeSpec === 'carbon_ceramic' ? 0xb45309 : 0xd97706,
      )
    } else {
      hooks.brakeRotorMat.userData.baseColorHex = 0x64748b
      hooks.brakeRotorMat.color.setHex(0x64748b)
      hooks.brakeRotorMat.metalness = 0.91
      hooks.brakeRotorMat.roughness = 0.23
      hooks.brakeRotorMat.userData.baseRoughness = 0.23
      hooks.brakeCaliperMat.userData.baseColorHex = 0x334155
      hooks.brakeCaliperMat.color.setHex(0x334155)
    }

    const coolSpec = this.getEffectivePartSpec('cooling_loop') ?? 'dual_loop_liquid'
    const showLiquid = coolSpec !== 'air_cooled'
    const coolingVisible =
      (this.isolatedPartId === null || this.isolatedPartId === 'cooling_loop') &&
      this.partVisibilityOverrides.get('cooling_loop') !== false
    const layout = this.resolveDesiredDrivetrainLayout()
    for (const obj of hooks.coolingLiquidObjects) {
      obj.visible = showLiquid && coolingVisible
    }
    for (const obj of hooks.rearCoolingLoopObjects) {
      obj.visible =
        showLiquid &&
        coolingVisible &&
        (layout !== 'fwd' || coolSpec === 'cooling_dual_active')
    }
    hooks.coolingBodyMat.userData.baseColorHex =
      coolSpec === 'cooling_dual_active'
        ? 0x1e4054
        : showLiquid
          ? 0x1f3644
          : 0x475569
    hooks.coolingBodyMat.color.setHex(hooks.coolingBodyMat.userData.baseColorHex as number)

    this.syncDrivetrainLayout()

    const invSpec = this.getEffectivePartSpec('traction_inverter') ?? 'igbt_standard'
    const invHex =
      invSpec === 'sic_performance' || invSpec === 'inverter_sic' ? 0x475569 : 0x2d3748
    hooks.inverterBodyMat.userData.baseColorHex = invHex
    hooks.inverterBodyMat.color.setHex(invHex)

    const packSpec = this.getEffectivePartSpec('battery_pack') ?? 'lfp_prism'
    const packHex =
      packSpec === 'nmc_high_density' || packSpec === 'nmc_55'
        ? 0x312e81
        : packSpec === 'lfp_61'
          ? 0x1e293b
          : 0x262e3a
    hooks.batteryRailMat.userData.baseColorHex = packHex
    hooks.batteryRailMat.color.setHex(packHex)

    const suspSpec = this.getEffectivePartSpec('suspension_struts') ?? 'twin_tube_std'
    const suspHex =
      suspSpec === 'adaptive_monotube' || suspSpec === 'susp_multilink_indian'
        ? 0x38bdf8
        : 0x64748b
    hooks.strutSpringMat.userData.baseColorHex = suspHex
    hooks.strutSpringMat.color.setHex(suspHex)

    const tireSpec = this.getEffectivePartSpec('tyres_hubs') ?? 'eco_low_crr'
    const alloyHex =
      tireSpec === 'all_terrain_grip' || tireSpec === 'tyres_17_all_season_itpms'
        ? 0x948364
        : 0x7c8798
    hooks.alloyMat.userData.baseColorHex = alloyHex
    hooks.alloyMat.color.setHex(alloyHex)
  }

  getDrivetrainLayout(): DrivetrainLayout {
    return this.rig.specHooks.drivetrainLayout
  }

  setDrivetrainLayout(layout: DrivetrainLayout | null): void {
    this.drivetrainLayoutOverride = layout
    this.visualsDirty = true
    this.refreshPartVisuals()
  }

  private resolveDesiredDrivetrainLayout(): DrivetrainLayout {
    if (this.drivetrainLayoutOverride !== null) {
      return this.drivetrainLayoutOverride
    }
    const motorSpec = this.getEffectivePartSpec('pmsm_motor') ?? 'pmsm_ipm_std'
    const arch = this.rig.archetype
    if (
      arch === 'coupe_suv' ||
      arch === 'pickup_utility' ||
      motorSpec === 'pmsm_hairpin_oil' ||
      motorSpec === 'pmsm_128kw'
    ) {
      return 'awd'
    }
    if (arch === 'fastback_sedan') {
      return 'rwd'
    }
    return 'fwd'
  }

  private syncDrivetrainLayout(): void {
    const hooks = this.rig.specHooks
    const layout = this.resolveDesiredDrivetrainLayout()
    hooks.drivetrainLayout = layout

    const primaryAxleX = layout === 'rwd' ? -BASE_AXLE_HALF_X : BASE_AXLE_HALF_X
    this.rig.parts.pmsm_motor.anchorLocal.set(primaryAxleX, WHEEL_RADIUS_M, 0)
    this.rig.parts.reduction_gearbox.anchorLocal.set(primaryAxleX, WHEEL_RADIUS_M, -0.18)

    const motorVisible =
      (this.isolatedPartId === null || this.isolatedPartId === 'pmsm_motor') &&
      this.partVisibilityOverrides.get('pmsm_motor') !== false
    const gearboxVisible =
      (this.isolatedPartId === null || this.isolatedPartId === 'reduction_gearbox') &&
      this.partVisibilityOverrides.get('reduction_gearbox') !== false

    hooks.frontEduGroup.visible = motorVisible && layout !== 'rwd'
    hooks.rearEduGroup.visible = motorVisible && layout !== 'fwd'
    hooks.frontGearboxGroup.visible = gearboxVisible && layout !== 'rwd'
    hooks.rearGearboxGroup.visible = gearboxVisible && layout !== 'fwd'
  }

  private updateCameraProjections(): void {
    const aspect = this.width / Math.max(this.height, 1)
    this.perspectiveCamera.aspect = aspect
    this.perspectiveCamera.updateProjectionMatrix()

    const halfW = this.orthoBaseHalfHeight * aspect
    this.orthographicCamera.left = -halfW
    this.orthographicCamera.right = halfW
    this.orthographicCamera.top = this.orthoBaseHalfHeight
    this.orthographicCamera.bottom = -this.orthoBaseHalfHeight
    this.orthographicCamera.updateProjectionMatrix()
  }

  getProjectionMode(): CameraProjection {
    return this.projectionMode
  }

  setProjectionMode(mode: CameraProjection): void {
    if (mode === this.projectionMode) return
    if (this.openingSequence.isActive()) {
      this.cancelOpeningSequence(false)
    }
    const target = this.controls ? this.controls.target : this.controlsTargetGoal
    const prevCam = this.activeCamera

    if (mode === 'orthographic') {
      const dist = Math.max(prevCam.position.distanceTo(target), 1.6)
      this.orthoBaseHalfHeight =
        Math.tan(THREE.MathUtils.degToRad(this.perspectiveCamera.fov * 0.5)) * dist
      this.orthoTargetHalfHeight = this.orthoBaseHalfHeight
      this.orthographicCamera.position.copy(prevCam.position)
      this.orthographicCamera.quaternion.copy(prevCam.quaternion)
      this.orthographicCamera.up.copy(prevCam.up)
      this.orthographicCamera.zoom = 1.0
      this.projectionMode = 'orthographic'
      this.activeCamera = this.orthographicCamera
      this.updateCameraProjections()
    } else {
      const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.perspectiveCamera.fov * 0.5))
      const effectiveHalfH =
        this.orthoBaseHalfHeight / Math.max(this.orthographicCamera.zoom, 0.25)
      const desiredDist = Math.min(Math.max(effectiveHalfH / tanHalfFov, 1.6), 16.0)
      const dir = prevCam.position.clone().sub(target)
      if (dir.lengthSq() < 1e-6) {
        dir.set(0, 0, 1)
      } else {
        dir.normalize()
      }
      this.perspectiveCamera.position.copy(target).addScaledVector(dir, desiredDist)
      this.perspectiveCamera.up.copy(prevCam.up)
      this.perspectiveCamera.lookAt(target)
      this.projectionMode = 'perspective'
      this.activeCamera = this.perspectiveCamera
      this.updateCameraProjections()
    }

    if (this.controls) {
      this.controls.object = this.activeCamera
      this.controls.update()
    }
  }

  setCameraView(preset: CameraPreset): void {
    if (this.openingSequence.isActive()) {
      this.cancelOpeningSequence(false)
    }
    if (this.benchPartId !== null) {
      const aspect = this.width / Math.max(1, this.height)
      const pose = this.bench.getFramingPose(
        preset as BenchCameraPreset,
        aspect,
        this.perspectiveCamera.fov,
      )
      this.cameraTargetPos.copy(pose.position)
      this.controlsTargetGoal.copy(pose.target)
      this.orthoTargetHalfHeight = pose.orthoHalfHeight
      this.cameraLerpActive = true
      return
    }
    const pose = CAMERA_PRESETS[preset]
    this.cameraTargetPos.copy(pose.position)
    this.controlsTargetGoal.copy(pose.target)
    const targetDist = Math.max(pose.position.distanceTo(pose.target), 1.6)
    this.orthoTargetHalfHeight =
      Math.tan(THREE.MathUtils.degToRad(this.perspectiveCamera.fov * 0.5)) * targetDist
    this.cameraLerpActive = true
  }

  setAutoOrbit(enabled: boolean): void {
    this.autoOrbitEnabled = enabled
    if (this.controls) {
      this.controls.autoRotateSpeed = 0.9
      this.controls.autoRotate = enabled && !this.cameraLerpActive
    }
  }

  setRoadMotion(enabled: boolean): void {
    this.roadMotionEnabled = enabled
  }

  setXRayOpacity(val: number): void {
    const clamped = Math.min(Math.max(val, 0.0), 1.0)
    this.xRayOpacity = clamped
    if (!this.openingSequence.isActive()) {
      this.applyShellOpacity()
    }
  }

  isBodyXRayEnabled(): boolean {
    return this.shellVisible && this.xRayOpacity < 0.55
  }

  toggleBodyXRay(): boolean {
    if (!this.shellVisible) {
      this.shellVisible = true
      this.setXRayOpacity(0.18)
      return true
    }
    const nextEnabled = !this.isBodyXRayEnabled()
    this.setXRayOpacity(nextEnabled ? 0.18 : 1.0)
    return nextEnabled
  }

  resetCamera(): void {
    this.setCameraView('iso')
  }

  focusPartCamera(partId: DesignPartId | null): void {
    if (this.openingSequence.isActive()) {
      this.cancelOpeningSequence(false)
    }
    if (this.benchPartId !== null || partId === null) {
      this.setCameraView('iso')
      return
    }
    const matchingAnchor =
      this.contextAnchor?.partId === partId
        ? this.contextAnchor
        : this.pinnedAnchor?.partId === partId
          ? this.pinnedAnchor
          : this.hoveredAnchor?.partId === partId
            ? this.hoveredAnchor
            : null
    this.setSelectedPart(partId, true, matchingAnchor, true)
  }

  private applyShellOpacity(opacityOverride?: number): void {
    const factor = this.isolatedPartId !== null ? 0.14 : 1.0
    const effectiveXRay =
      opacityOverride ??
      (this.showcaseReel.isActive() ? this.showcaseReel.getCurrentShellOpacity() : this.xRayOpacity)
    const solidStudioShell = effectiveXRay >= 0.92 && factor === 1.0
    for (const shellGroup of this.rig.shellGroups) {
      shellGroup.visible = this.shellVisible
    }
    for (const mat of this.rig.shellMaterials) {
      const isGlass = mat.userData.shellLayer === 'upper'
      if (solidStudioShell && !isGlass) {
        if (mat.transparent) {
          mat.transparent = false
          mat.depthWrite = true
          mat.needsUpdate = true
        }
        mat.opacity = 1.0
        mat.visible = this.shellVisible
      } else {
        if (!mat.transparent) {
          mat.transparent = true
          mat.depthWrite = false
          mat.needsUpdate = true
        }
        const ratio = typeof mat.userData.opacityScale === 'number' ? mat.userData.opacityScale : 1.0
        const val =
          solidStudioShell && isGlass
            ? 0.56
            : Math.min(0.92, effectiveXRay * ratio) * factor
        mat.opacity = val
        mat.visible = this.shellVisible && val > 0.005
      }
    }
    for (const edge of this.rig.shellEdges) {
      edge.visible = this.shellVisible
      if (edge.material instanceof THREE.LineBasicMaterial) {
        if (this.shellInsertRemainingS > 0.0) {
          const shellEnv = Math.sin(
            (1.0 - this.shellInsertRemainingS / SWAP_HIGHLIGHT_DURATION_S) * Math.PI,
          )
          edge.material.color.setHex(0x38bdf8)
          edge.material.opacity = Math.min(1.0, 0.45 + 0.55 * shellEnv)
        } else {
          edge.material.color.setHex(0x8c96a6)
          if (this.isolatedPartId !== null) {
            edge.material.opacity = 0.15
          } else if (opacityOverride !== undefined) {
            const ghostFactor = Math.min(
              Math.max((0.96 - opacityOverride) / (0.96 - 0.14), 0.0),
              1.0,
            )
            edge.material.opacity = 0.08 + ghostFactor * 0.58
          } else {
            edge.material.opacity = 0.45
          }
        }
      }
    }
  }

  setExplodedFactor(factor: number): void {
    const clamped = Math.min(Math.max(factor, 0.0), 1.0)
    if (clamped > 0.005 && this.openingSequence.isActive()) {
      this.cancelOpeningSequence(false)
    }
    this.targetExplodeFactor = clamped
  }

  setExplodedView(enabled: boolean): void {
    this.setExplodedFactor(enabled ? 1.0 : 0.0)
  }

  onOpeningSequenceChange(cb: OpeningSequenceCallback): () => void {
    this.sequenceCallbacks.add(cb)
    const cur = this.openingSequence.advance(0.0, this.xRayOpacity)
    cb(this.buildSequenceUIState(cur))
    return () => {
      this.sequenceCallbacks.delete(cb)
    }
  }

  onOpeningCalloutMove(cb: OpeningCalloutMoveCallback): () => void {
    this.sequenceCalloutMoveCallbacks.add(cb)
    return () => {
      this.sequenceCalloutMoveCallbacks.delete(cb)
    }
  }

  skipOpeningSequence(): void {
    if (!this.openingSequence.isActive()) return
    this.cancelOpeningSequence(true)
  }

  replayOpeningSequence(): void {
    if (this.showcaseReel.isActive()) return
    this.startOpeningSequenceInternal(true)
  }

  isShowcaseMode(): boolean {
    return this.showcaseReel.isActive()
  }

  onShowcaseStateChange(cb: ShowcaseStateCallback): () => void {
    this.showcaseStateCallbacks.add(cb)
    return () => {
      this.showcaseStateCallbacks.delete(cb)
    }
  }

  onShowcaseCue(cb: ShowcaseCueCallback): () => void {
    this.showcaseCueCallbacks.add(cb)
    return () => {
      this.showcaseCueCallbacks.delete(cb)
    }
  }

  setShowcaseMode(enabled: boolean): void {
    if (enabled === this.showcaseReel.isActive()) return
    if (enabled) {
      if (this.openingSequence.isActive()) {
        this.cancelOpeningSequence(false)
      }
      if (this.projectionMode !== 'perspective') {
        this.setProjectionMode('perspective')
      }
      this.cameraLerpActive = false
      this.autoOrbitEnabled = false
      this.isolatedPartId = null
      this.hoveredPartId = null
      this.hoveredModuleId = null
      this.hoveredAnchor = null
      this.calloutPinnedPartId = null
      this.pinnedAnchor = null
      this.contextAnchor = null
      this.calloutHoverLocked = false
      this.showcaseHadSectionCut = false
      this.lastShowcaseEmitKey = ''
      if (this.lastCalloutEmitKey !== 'null') {
        this.lastCalloutEmitKey = 'null'
        for (const cb of this.calloutCallbacks) cb(null)
      }
      const cues = this.showcaseReel.start()
      const initEval = this.showcaseReel.advance(0.0).evalRes
      this.emitShowcaseState(initEval, true)
      for (const cue of cues) {
        for (const cb of this.showcaseCueCallbacks) cb(cue)
      }
    } else {
      this.showcaseReel.stop()
      this.showcaseHadSectionCut = false
      if (this.benchPartId !== null) {
        this.setPartBench(null)
      }
      this.bench.setInternalExplodeFactor(0.0)
      this.targetExplodeFactor = 0.0
      this.displayedExplodeFactor = 0.0
      this.xRayOpacity = 0.18
      this.setSectionCut({ enabled: false, position: 0.5, flipped: false })
      this.applyShellOpacity()
      this.setCameraView('iso')
      this.visualsDirty = true
      this.refreshPartVisuals()
      const stopEval = this.showcaseReel.advance(0.0).evalRes
      this.emitShowcaseState(stopEval, true)
    }
  }

  private emitShowcaseState(evalRes: ShowcaseReelEvaluation, force = false): void {
    if (this.showcaseStateCallbacks.size === 0) return
    const pBucket = Math.round(evalRes.chapterProgressPct * 0.5)
    const emitKey = `${evalRes.active}:${evalRes.chapter.stepIndex}:${pBucket}`
    if (!force && emitKey === this.lastShowcaseEmitKey) return
    this.lastShowcaseEmitKey = emitKey
    const state: ShowcaseReelUIState = {
      active: evalRes.active,
      chapter: evalRes.chapter,
      progressPct: evalRes.chapterProgressPct,
    }
    for (const cb of this.showcaseStateCallbacks) {
      cb(state)
    }
  }

  private startOpeningSequenceInternal(resetUserSelection: boolean): void {
    if (resetUserSelection) {
      if (this.projectionMode !== 'perspective') {
        this.setProjectionMode('perspective')
      }
      this.isolatedPartId = null
      this.calloutPinnedPartId = null
      this.targetExplodeFactor = 0.0
      this.displayedExplodeFactor = 0.0
    }
    this.cameraLerpActive = false
    this.autoOrbitEnabled = false
    this.displayedShellFactor = 0.0
    this.displayedPartExplode = {}
    this.hasResidualSequenceExplode = false
    this.sequenceHighlightSet.clear()
    this.lastSeqEmitKey = ''
    this.lastSeqCalloutMoveKey = ''

    this.openingSequence.start()
    const initEval = this.openingSequence.advance(0.0, this.xRayOpacity)
    if (this.controls) {
      const prevDamp = this.controls.enableDamping
      this.controls.enableDamping = false
      this.activeCamera.position.copy(initEval.cameraPosition)
      this.controls.target.copy(initEval.cameraTarget)
      this.controls.update()
      this.controls.enableDamping = prevDamp
    } else {
      this.activeCamera.position.copy(initEval.cameraPosition)
    }
    this.applyShellOpacity(initEval.shellOpacity)
    this.visualsDirty = true
    this.refreshPartVisuals()
    this.emitSequenceState(initEval, true)
  }

  private cancelOpeningSequence(resetCameraToHero: boolean): void {
    if (!this.openingSequence.isActive()) return
    this.openingSequence.cancel()
    this.hasResidualSequenceExplode = true
    this.sequenceHighlightSet.clear()
    this.applyShellOpacity()
    this.visualsDirty = true
    this.refreshPartVisuals()
    if (resetCameraToHero) {
      const pose = CAMERA_PRESETS.iso
      this.cameraTargetPos.copy(pose.position)
      this.controlsTargetGoal.copy(pose.target)
      this.cameraLerpActive = true
    } else {
      this.cameraLerpActive = false
    }
    const idleEval = this.openingSequence.advance(0.0, this.xRayOpacity)
    this.emitSequenceState(idleEval, true)
  }

  private projectStageCalloutCoords(stage: OpeningCalloutStage | null): {
    x: number
    y: number
    visible: boolean
  } {
    if (!stage || this.width <= 0 || this.height <= 0 || !(stage.partId in this.rig.parts)) {
      return { x: 0, y: 0, visible: false }
    }
    this.computePartWorldAnchor(stage.partId, this.tmpProjectVec, false)
    this.tmpProjectVec.project(this.activeCamera)
    if (this.tmpProjectVec.z > 1.0) {
      return { x: 0, y: 0, visible: false }
    }
    return {
      x: (this.tmpProjectVec.x * 0.5 + 0.5) * this.width,
      y: (-this.tmpProjectVec.y * 0.5 + 0.5) * this.height,
      visible: true,
    }
  }

  private buildSequenceUIState(evalRes: OpeningSequenceEvaluation): OpeningSequenceUIState {
    const coords = this.projectStageCalloutCoords(evalRes.activeStage)
    return {
      active: evalRes.active,
      completed: evalRes.completed,
      phase: evalRes.phase,
      phaseCode: evalRes.phaseCode,
      phaseLabel: evalRes.phaseLabel,
      progress: evalRes.progress,
      stage: evalRes.activeStage
        ? {
            ...evalRes.activeStage,
            screenX: coords.x,
            screenY: coords.y,
            visible: coords.visible,
          }
        : null,
    }
  }

  private emitSequenceState(evalRes: OpeningSequenceEvaluation, force = false): void {
    const coords = this.projectStageCalloutCoords(evalRes.activeStage)
    if (this.sequenceCalloutMoveCallbacks.size > 0) {
      const moveKey = `${coords.visible ? 1 : 0}:${Math.round(coords.x)}:${Math.round(coords.y)}:${this.width}:${this.height}`
      if (force || moveKey !== this.lastSeqCalloutMoveKey) {
        this.lastSeqCalloutMoveKey = moveKey
        for (const cb of this.sequenceCalloutMoveCallbacks) {
          cb({
            x: coords.x,
            y: coords.y,
            width: this.width,
            height: this.height,
            visible: evalRes.active && coords.visible && evalRes.activeStage !== null,
          })
        }
      }
    }
    if (this.sequenceCallbacks.size === 0) return
    const pBucket = Math.round(evalRes.progress * 50)
    const stageKey = evalRes.activeStage?.partId ?? 'none'
    const emitKey = `${evalRes.active}:${evalRes.completed}:${evalRes.phase}:${stageKey}:${pBucket}`
    if (!force && emitKey === this.lastSeqEmitKey) return
    this.lastSeqEmitKey = emitKey
    const state = this.buildSequenceUIState(evalRes)
    for (const cb of this.sequenceCallbacks) {
      cb(state)
    }
  }

  setDisplayMode(mode: ViewportDisplayMode): void {
    this.displayMode = mode
    for (const mat of this.rig.moduleMaterials) {
      if (mat.uniforms.uHealthMode) {
        mat.uniforms.uHealthMode.value = mode === 'health' ? 1.0 : 0.0
      }
      if (mat.uniforms.uThermalOverlay) {
        mat.uniforms.uThermalOverlay.value = this.thermalOverlayEnabled ? 1.0 : 0.0
      }
    }
    this.visualsDirty = true
    this.refreshPartVisuals()
  }

  setThermalOverlay(enabled: boolean): void {
    this.thermalOverlayEnabled = enabled
    for (const mat of this.rig.moduleMaterials) {
      if (mat.uniforms.uThermalOverlay) {
        mat.uniforms.uThermalOverlay.value = enabled ? 1.0 : 0.0
      }
    }
    this.visualsDirty = true
    this.refreshPartVisuals()
  }

  getThermalOverlay(): boolean {
    return this.thermalOverlayEnabled
  }

  setInternalExplodeFactor(factor: number): void {
    this.bench.setInternalExplodeFactor(factor)
  }

  onSectionCutCoordChange(cb: SectionCutCoordCallback): () => void {
    this.sectionCoordCallbacks.add(cb)
    return () => {
      this.sectionCoordCallbacks.delete(cb)
    }
  }

  setSectionCut(patch: Partial<SectionCutState>): void {
    const nextEnabled = patch.enabled ?? this.sectionCutState.enabled
    if (nextEnabled && this.openingSequence.isActive()) {
      this.cancelOpeningSequence(false)
    }
    this.sectionCutState = {
      enabled: nextEnabled,
      axis: patch.axis ?? this.sectionCutState.axis,
      position:
        patch.position !== undefined
          ? Math.min(Math.max(patch.position, 0.0), 1.0)
          : this.sectionCutState.position,
      flipped: patch.flipped ?? this.sectionCutState.flipped,
    }
    this.updateSectionClipPlaneAndReticle()
    const snapshot = { ...this.sectionCutState }
    for (const cb of this.sectionStateChangeCallbacks) cb(snapshot)
  }

  onSectionStateChange(cb: SectionStateChangeCallback): () => void {
    this.sectionStateChangeCallbacks.add(cb)
    return () => {
      this.sectionStateChangeCallbacks.delete(cb)
    }
  }

  getSectionCutState(): SectionCutState {
    return { ...this.sectionCutState }
  }

  private getActiveSectionBounds(): SectionPlaneBounds {
    if (this.benchPartId !== null) {
      return this.bench.getSectionBounds()
    }
    const exp = this.displayedExplodeFactor
    const halfLen = this.displayedLengthMm / 2000.0 + 0.14 + exp * 0.36
    const halfWid = this.displayedWidthMm / 2000.0 + 0.14 + exp * 0.44
    const minY = Math.min(0.0, -0.02 - exp * 0.36)
    const maxY = this.displayedHeightMm / 1000.0 + 0.14 + exp * 0.75
    return {
      minX: -halfLen,
      maxX: halfLen,
      minY,
      maxY,
      minZ: -halfWid,
      maxZ: halfWid,
    }
  }

  private updateSectionClipPlaneAndReticle(): void {
    if (!this.sectionCutState.enabled) {
      this.sectionClipPlane.normal.set(-1, 0, 0)
      this.sectionClipPlane.constant = 10000
      this.sectionReticleGroup.visible = false
      if (this.lastSectionCoordMm !== null) {
        this.lastSectionCoordMm = null
        for (const cb of this.sectionCoordCallbacks) cb(0)
      }
      return
    }

    const bounds = this.getActiveSectionBounds()
    const pos = Math.min(Math.max(this.sectionCutState.position, 0.0), 1.0)
    const sign = this.sectionCutState.flipped ? 1.0 : -1.0
    const spanX = Math.max(bounds.maxX - bounds.minX, 0.1)
    const spanY = Math.max(bounds.maxY - bounds.minY, 0.1)
    const spanZ = Math.max(bounds.maxZ - bounds.minZ, 0.1)
    const pad = Math.min(Math.max(Math.max(spanX, spanY, spanZ) * 0.06, 0.02), 0.14)
    const centerX = (bounds.minX + bounds.maxX) * 0.5
    const centerY = (bounds.minY + bounds.maxY) * 0.5
    const centerZ = (bounds.minZ + bounds.maxZ) * 0.5

    let cutCoord = 0.0
    if (this.sectionCutState.axis === 'x') {
      cutCoord = THREE.MathUtils.lerp(bounds.minX, bounds.maxX, pos)
      this.sectionClipPlane.normal.set(sign, 0, 0)
      this.sectionClipPlane.constant = -sign * cutCoord
      this.sectionReticleGroup.rotation.set(0, Math.PI * 0.5, 0)
      this.sectionReticleGroup.position.set(cutCoord, centerY, centerZ)
      this.sectionReticleGroup.scale.set(spanZ + pad, spanY + pad, 1)
    } else if (this.sectionCutState.axis === 'y') {
      cutCoord = THREE.MathUtils.lerp(bounds.minY, bounds.maxY, pos)
      this.sectionClipPlane.normal.set(0, sign, 0)
      this.sectionClipPlane.constant = -sign * cutCoord
      this.sectionReticleGroup.rotation.set(-Math.PI * 0.5, 0, 0)
      this.sectionReticleGroup.position.set(centerX, cutCoord, centerZ)
      this.sectionReticleGroup.scale.set(spanX + pad, spanZ + pad, 1)
    } else {
      cutCoord = THREE.MathUtils.lerp(bounds.minZ, bounds.maxZ, pos)
      this.sectionClipPlane.normal.set(0, 0, sign)
      this.sectionClipPlane.constant = -sign * cutCoord
      this.sectionReticleGroup.rotation.set(0, 0, 0)
      this.sectionReticleGroup.position.set(centerX, centerY, cutCoord)
      this.sectionReticleGroup.scale.set(spanX + pad, spanY + pad, 1)
    }

    this.sectionReticleGroup.visible = true
    const coordMm = Math.round(cutCoord * 1000)
    if (coordMm !== this.lastSectionCoordMm) {
      this.lastSectionCoordMm = coordMm
      for (const cb of this.sectionCoordCallbacks) cb(coordMm)
    }
  }

  isolateSelectedPart(enabled: boolean): void {
    const target = enabled ? (this.selectedPartId ?? 'battery_pack') : null
    this.setIsolatedPart(target)
  }

  setIsolatedPart(partId: DesignPartId | null): void {
    this.isolatedPartId = partId
    this.applyShellOpacity()
    this.visualsDirty = true
    this.refreshPartVisuals()
  }

  onBenchChange(cb: BenchChangeCallback): () => void {
    this.benchChangeCallbacks.add(cb)
    return () => {
      this.benchChangeCallbacks.delete(cb)
    }
  }

  onBenchOpenRequest(cb: BenchOpenRequestCallback): () => void {
    this.benchOpenRequestCallbacks.add(cb)
    return () => {
      this.benchOpenRequestCallbacks.delete(cb)
    }
  }

  setPartBench(partId: DesignPartId | null): void {
    this.setPartBenchTarget(partId)
  }

  setPartBenchTarget(targetId: string | null): void {
    if (targetId === null) {
      if (this.benchPartId === null) return
    } else {
      const currentTarget = this.bench.getActiveSubPartId() ?? this.benchPartId
      if (targetId === currentTarget) return
    }

    if (targetId !== null && this.openingSequence.isActive()) {
      this.cancelOpeningSequence(false)
    }

    this.calloutPinnedPartId = null
    this.hoveredPartId = null
    this.hoveredModuleId = null
    this.hoveredAnchor = null
    this.pinnedAnchor = null
    this.contextAnchor = null
    this.calloutHoverLocked = false
    if (this.lastCalloutEmitKey !== 'null') {
      this.lastCalloutEmitKey = 'null'
      for (const cb of this.calloutCallbacks) cb(null)
    }

    if (targetId !== null) {
      this.syncSpecVisuals()
      if (this.benchPartId === null && this.controls) {
        this.savedVehicleCameraPose = {
          position: this.activeCamera.position.clone(),
          target: this.controls.target.clone(),
          orthoHalfHeight: this.orthoBaseHalfHeight,
          minDistance: this.controls.minDistance,
          maxDistance: this.controls.maxDistance,
        }
      }

      this.rig.root.rotation.z = 0
      this.rig.root.position.y = 0
      this.rig.root.updateMatrixWorld(true)

      const aspect = this.width / Math.max(1, this.height)
      const res = this.bench.enterTarget(targetId, this.rig, aspect, this.perspectiveCamera.fov)
      this.benchPartId = res.info.partId
      this.bench.setClippingPlanes([this.sectionClipPlane])
      this.updateSectionClipPlaneAndReticle()

      this.rig.root.visible = false
      this.stageGroup.visible = false
      this.rainLines.visible = false
      this.windLines.visible = false

      this.perspectiveCamera.near = 0.025
      this.updateCameraProjections()

      if (this.controls) {
        this.controls.minDistance = res.framing.minDistance
        this.controls.maxDistance = res.framing.maxDistance
      }
      this.cameraTargetPos.copy(res.framing.position)
      this.controlsTargetGoal.copy(res.framing.target)
      this.orthoTargetHalfHeight = res.framing.orthoHalfHeight
      this.cameraLerpActive = true

      for (const cb of this.benchSubPartChangeCallbacks) cb(null)
      for (const cb of this.benchChangeCallbacks) {
        cb(res.info)
      }
    } else {
      this.bench.clear()
      this.benchPartId = null

      this.rig.root.visible = true
      this.stageGroup.visible = true

      this.perspectiveCamera.near = 0.1
      this.updateCameraProjections()

      if (this.controls) {
        this.controls.minDistance = this.savedVehicleCameraPose?.minDistance ?? 0.85
        this.controls.maxDistance = this.savedVehicleCameraPose?.maxDistance ?? 16.0
      }
      if (this.savedVehicleCameraPose) {
        this.cameraTargetPos.copy(this.savedVehicleCameraPose.position)
        this.controlsTargetGoal.copy(this.savedVehicleCameraPose.target)
        this.orthoTargetHalfHeight = this.savedVehicleCameraPose.orthoHalfHeight
        this.cameraLerpActive = true
        this.savedVehicleCameraPose = null
      }

      this.visualsDirty = true
      this.refreshPartVisuals()
      this.updateSectionClipPlaneAndReticle()
      for (const cb of this.benchSubPartChangeCallbacks) cb(null)
      for (const cb of this.benchChangeCallbacks) {
        cb(null)
      }
    }
  }

  getActiveBenchTargetId(): string | null {
    return this.bench.getActiveSubPartId() ?? this.benchPartId
  }

  setBenchIsolatedSubPart(subPartId: string | null, soloVisibility = true): void {
    if (this.benchPartId === null) return
    this.bench.setIsolatedSubPart(subPartId, soloVisibility)
    if (subPartId === null) {
      for (const cb of this.benchSubPartChangeCallbacks) cb(null)
    }
  }

  onBenchSubPartChange(cb: BenchSubPartChangeCallback): () => void {
    this.benchSubPartChangeCallbacks.add(cb)
    return () => {
      this.benchSubPartChangeCallbacks.delete(cb)
    }
  }

  setBenchHoveredSubComponent(query: string | null): void {
    if (this.benchPartId === null) return
    this.bench.setHighlightedSubComponent(query)
  }

  setCalloutHoverLock(locked: boolean): void {
    this.calloutHoverLocked = locked
    if (!locked) {
      this.pointerDirty = true
    }
  }

  getBodyArchetype(): VehicleArchetypeId {
    return this.rig.archetype
  }

  onBodyArchetypeChange(cb: BodyArchetypeChangeCallback): () => void {
    this.bodyArchetypeCallbacks.add(cb)
    return () => {
      this.bodyArchetypeCallbacks.delete(cb)
    }
  }

  setBodyArchetype(
    archetype: VehicleArchetypeId | null,
    applyArchetypeProportions = true,
  ): void {
    const resolved =
      archetype ?? resolveArchetypeForBodyStyle(this.targetProportions.body_style)
    const arch = ARCHETYPE_DEFAULT_ARCHITECTURES[resolved]
    const rebuilt = swapRigVisualArchitecture(this.rig, arch)
    if (rebuilt) {
      this.hoveredAnchor = null
      this.pinnedAnchor = null
      this.contextAnchor = null
      this.rebuildSpinningObjectSet()
      this.applySectionClipToRig()
      this.applyShellOpacity()
      this.visualsDirty = true
      this.refreshPartVisuals()
      for (const cb of this.bodyArchetypeCallbacks) {
        cb(resolved)
      }
    }
    if (archetype !== null && applyArchetypeProportions) {
      this.targetProportions = { ...ARCHETYPE_DEFAULT_PROPORTIONS[archetype] }
    }
    this.proportionsDirty = true
  }

  setVisualArchitecture(
    arch: VehicleVisualArchitecture | null,
    applyDimensions = true,
  ): void {
    const resolvedArch = arch ?? ARCHETYPE_DEFAULT_ARCHITECTURES.compact_suv
    const prevArchetype = this.rig.archetype
    const rebuilt = swapRigVisualArchitecture(this.rig, resolvedArch)
    if (rebuilt) {
      this.hoveredAnchor = null
      this.pinnedAnchor = null
      this.contextAnchor = null
      this.rebuildSpinningObjectSet()
      this.applySectionClipToRig()
      this.applyShellOpacity()
      this.visualsDirty = true
      this.refreshPartVisuals()
      if (this.rig.archetype !== prevArchetype) {
        for (const cb of this.bodyArchetypeCallbacks) {
          cb(this.rig.archetype)
        }
      }
    }
    if (applyDimensions) {
      const baseProps = ARCHETYPE_DEFAULT_PROPORTIONS[resolvedArch.body_archetype]
      this.targetProportions = {
        ...baseProps,
        body_archetype: resolvedArch.body_archetype,
        wheelbase_mm: resolvedArch.wheelbase_mm,
        track_width_mm: resolvedArch.track_width_mm,
        ground_clearance_mm: resolvedArch.ground_clearance_mm,
        height_mm: resolvedArch.roof_height_mm,
        roof_height_mm: resolvedArch.roof_height_mm,
        front_fascia_style: resolvedArch.front_fascia_style,
        wheel_spoke_style: resolvedArch.wheel_spoke_style,
        paint_finish_preset: resolvedArch.paint_finish_preset,
        aero_package: resolvedArch.aero_package,
      }
    }
    this.proportionsDirty = true
  }

  setVehicleProportions(proportions: VehicleProportions | null): void {
    const nextProps = proportions ? { ...proportions } : { ...DEFAULT_PROPORTIONS }
    this.targetProportions = nextProps

    const resolvedArch = resolveVisualArchitectureFromProportions(nextProps)
    const prevArchetype = this.rig.archetype
    if (swapRigVisualArchitecture(this.rig, resolvedArch)) {
      this.hoveredAnchor = null
      this.pinnedAnchor = null
      this.contextAnchor = null
      this.rebuildSpinningObjectSet()
      this.applySectionClipToRig()
      this.applyShellOpacity()
      this.visualsDirty = true
      this.refreshPartVisuals()
      if (this.rig.archetype !== prevArchetype) {
        for (const cb of this.bodyArchetypeCallbacks) {
          cb(this.rig.archetype)
        }
      }
    }
    this.proportionsDirty = true
  }

  setDesignAutoFocus(enabled: boolean): void {
    this.designAutoFocus = enabled
  }

  setDesignSpecOverrides(specs: Partial<Record<DesignPartId, string>> | null): void {
    this.designSpecOverrides = specs ? { ...specs } : null
    this.visualsDirty = true
    this.refreshPartVisuals()
  }

  setCoGMarker(
    state: { visible: boolean; xM: number; yM: number; zM: number } | null,
  ): void {
    const nextVisible = Boolean(state?.visible)
    if (state) {
      this.cogTargetPos.set(state.xM, state.yM, state.zM)
      if (!this.cogVisible && nextVisible) {
        this.cogCurrentPos.copy(this.cogTargetPos)
      }
    }
    this.cogVisible = nextVisible
    if (!nextVisible) {
      this.cogMarkerGroup.visible = false
      if (this.cogPlumbLine) this.cogPlumbLine.visible = false
      if (this.cogGroundRing) this.cogGroundRing.visible = false
    }
  }

  private glanceCameraAtPart(partId: DesignPartId): void {
    if (!this.controls || this.benchPartId !== null) return
    if (this.openingSequence.isActive()) {
      this.cancelOpeningSequence(false)
    }
    const focusPoint = this.computePartWorldAnchor(partId, new THREE.Vector3(), false, null)
    this.controlsTargetGoal.copy(focusPoint)

    const sideSign = this.activeCamera.position.z >= -0.05 ? 1.0 : -1.0
    let offsetVec: THREE.Vector3
    if (
      partId === 'tyres_hubs' ||
      partId === 'brake_system' ||
      partId === 'suspension_struts' ||
      partId === 'eps_steering_rack'
    ) {
      offsetVec = new THREE.Vector3(1.18, 0.58, 2.05 * sideSign)
    } else if (
      partId === 'battery_pack' ||
      partId === 'battery_thermal_plate' ||
      partId === 'underbody_skid_plate' ||
      partId === 'hv_busbar_harness'
    ) {
      offsetVec = new THREE.Vector3(2.25, 1.38, 2.18 * sideSign)
    } else if (
      partId === 'pmsm_motor' ||
      partId === 'reduction_gearbox' ||
      partId === 'traction_inverter' ||
      partId === 'obc_charger' ||
      partId === 'ccs2_charge_port' ||
      partId === 'dcdc_converter' ||
      partId === 'aux_12v_battery' ||
      partId === 'radiator_fan_module' ||
      partId === 'hv_pdu_junction' ||
      partId === 'cooling_loop' ||
      partId === 'hvac_heat_pump'
    ) {
      offsetVec = new THREE.Vector3(1.92, 1.05, 1.85 * sideSign)
    } else {
      offsetVec = new THREE.Vector3(2.45, 1.48, 2.35 * sideSign)
    }

    const dist = Math.max(offsetVec.length(), this.controls.minDistance)
    this.cameraTargetPos.copy(focusPoint).add(offsetVec)
    this.orthoTargetHalfHeight =
      Math.tan(THREE.MathUtils.degToRad(this.perspectiveCamera.fov * 0.5)) * dist
    this.cameraLerpActive = true
  }

  animateArchetypeSwap(): void {
    if (this.benchPartId !== null) return
    if (this.openingSequence.isActive()) {
      this.cancelOpeningSequence(false)
    }
    this.shellInsertRemainingS = SWAP_HIGHLIGHT_DURATION_S
    this.shellInsertWasActive = true
    this.applyShellOpacity()
    this.setCameraView('iso')
  }

  highlightPartSwap(partId: string, autoFocus = true): void {
    if (!(partId in this.rig.parts)) return
    const typedId = partId as DesignPartId
    this.swapHighlightPartId = typedId
    this.swapHighlightRemainingS = SWAP_HIGHLIGHT_DURATION_S
    this.swapInsertWasActive = true
    this.selectedPartId = typedId
    this.calloutPinnedPartId = typedId
    this.pinnedAnchor = null
    if (autoFocus || this.designAutoFocus) {
      this.glanceCameraAtPart(typedId)
    }
    this.visualsDirty = true
    this.refreshPartVisuals()
  }

  setHoveredPart(partId: DesignPartId | null): void {
    const resolved = partId !== null && partId in this.rig.parts ? partId : null
    if (this.externalHoveredPartId === resolved) return
    this.externalHoveredPartId = resolved
    this.visualsDirty = true
    this.refreshPartVisuals()
    this.emitCalloutPosition()
  }

  pulseFaultPart(
    partId: DesignPartId,
    options?: { isolate?: boolean; focusCamera?: boolean },
  ): void {
    if (!(partId in this.rig.parts) || this.benchPartId !== null) return
    if (this.openingSequence.isActive()) {
      this.cancelOpeningSequence(false)
    }
    this.selectedPartId = partId
    this.calloutPinnedPartId = partId
    this.pinnedAnchor = null
    if (options?.isolate) {
      this.isolatedPartId = partId
      this.applyShellOpacity()
    }
    this.faultPulsePartId = partId
    this.faultPulseRemainingS = FAULT_PULSE_DURATION_S
    if (options?.focusCamera ?? true) {
      this.focusCameraOnPart(partId, true, null)
    }
    this.visualsDirty = true
    this.refreshPartVisuals()
  }

  setCategoryFocus(categoryId: string | null): void {
    if (categoryId === null || categoryId.trim() === '') {
      this.focusedCategory = null
    } else {
      const normalized = CATEGORY_ALIASES[categoryId.trim().toLowerCase()] ?? null
      this.focusedCategory = normalized
    }
    this.visualsDirty = true
    this.refreshPartVisuals()
  }

  setPartVisibility(partId: string, visible: boolean): void {
    if (partId === 'body_shell' || partId === 'outer_shell' || partId === 'shell') {
      this.shellVisible = visible
      this.applyShellOpacity()
      return
    }
    if (!(partId in this.rig.parts)) return
    this.partVisibilityOverrides.set(partId as DesignPartId, visible)
    this.visualsDirty = true
    this.refreshPartVisuals()
  }

  onModuleSelect(cb: ModuleSelectCallback): () => void {
    this.moduleSelectCallbacks.add(cb)
    return () => {
      this.moduleSelectCallbacks.delete(cb)
    }
  }

  onPartSelect(cb: PartSelectCallback): () => void {
    this.partSelectCallbacks.add(cb)
    return () => {
      this.partSelectCallbacks.delete(cb)
    }
  }

  onPartHover(cb: PartHoverCallback): () => void {
    this.partHoverCallbacks.add(cb)
    return () => {
      this.partHoverCallbacks.delete(cb)
    }
  }

  onDesignPartSelect(cb: DesignPartSelectCallback): () => void {
    this.designPartSelectCallbacks.add(cb)
    return () => {
      this.designPartSelectCallbacks.delete(cb)
    }
  }

  onDesignPartHover(cb: DesignPartHoverCallback): () => void {
    this.designPartHoverCallbacks.add(cb)
    return () => {
      this.designPartHoverCallbacks.delete(cb)
    }
  }

  onCalloutUpdate(cb: CalloutCoordsCallback): () => void {
    this.calloutCallbacks.add(cb)
    return () => {
      this.calloutCallbacks.delete(cb)
    }
  }

  onContextMenuRequest(cb: ViewportContextMenuCallback): () => void {
    this.contextMenuCallbacks.add(cb)
    return () => {
      this.contextMenuCallbacks.delete(cb)
    }
  }

  getSelectedModuleId(): number | null {
    return this.selectedModuleId
  }

  getSelectedPartId(): DesignPartId | null {
    return this.selectedPartId
  }

  selectModule(moduleId: number | null): void {
    this.setSelectedModule(moduleId, false)
  }

  selectPart(partId: DesignPartId | null): void {
    this.setSelectedPart(partId, false, null, false)
  }

  dismissCallout(): void {
    this.calloutPinnedPartId = null
    this.pinnedAnchor = null
    this.emitCalloutPosition()
  }

  private resolveNonSpinningAncestor(obj: THREE.Object3D): THREE.Object3D {
    let cur: THREE.Object3D | null = obj
    while (cur !== null && cur !== this.rig.root) {
      if (this.spinningObjectSet.has(cur) && cur.parent !== null) {
        return cur.parent
      }
      cur = cur.parent
    }
    return obj
  }

  private buildAnchorTarget(
    partId: DesignPartId,
    moduleId: number | null,
    hitObject: THREE.Object3D,
    hitPoint: THREE.Vector3,
  ): PickAnchorTarget {
    if (moduleId !== null && hitObject instanceof THREE.Mesh) {
      if (hitObject.geometry.boundingBox === null) {
        hitObject.geometry.computeBoundingBox()
      }
      const box = hitObject.geometry.boundingBox
      if (box) {
        const localCenter = new THREE.Vector3()
        box.getCenter(localCenter)
        localCenter.y = box.max.y
        return {
          partId,
          moduleId,
          obj: hitObject,
          localPoint: localCenter,
        }
      }
    }
    const carrier = this.resolveNonSpinningAncestor(hitObject)
    carrier.updateMatrixWorld(true)
    const localPoint = carrier.worldToLocal(hitPoint.clone())
    return {
      partId,
      moduleId,
      obj: carrier,
      localPoint,
    }
  }

  private computePartBoundsRadius(
    partId: DesignPartId,
    preferredObj: THREE.Object3D | null = null,
  ): number {
    this.tmpBox3.makeEmpty()
    if (preferredObj !== null && preferredObj !== this.rig.root && isObjectChainVisible(preferredObj)) {
      this.tmpBox3.setFromObject(preferredObj)
    }
    if (this.tmpBox3.isEmpty()) {
      const binding = this.rig.parts[partId]
      for (const mesh of binding.pickMeshes) {
        if (isObjectChainVisible(mesh)) {
          this.tmpBox3.expandByObject(mesh)
        }
      }
    }
    if (this.tmpBox3.isEmpty()) return 0.75
    this.tmpBox3.getBoundingSphere(this.tmpBoundingSphere)
    return Math.min(Math.max(this.tmpBoundingSphere.radius, 0.25), 2.2)
  }

  private computePartWorldAnchor(
    partId: DesignPartId,
    out: THREE.Vector3,
    useTargetExplode = false,
    anchorOverride?: PickAnchorTarget | null,
  ): THREE.Vector3 {
    if (
      !useTargetExplode &&
      anchorOverride &&
      anchorOverride.partId === partId &&
      isObjectChainVisible(anchorOverride.obj)
    ) {
      this.rig.root.updateMatrixWorld(true)
      return out.copy(anchorOverride.localPoint).applyMatrix4(anchorOverride.obj.matrixWorld)
    }
    const binding = this.rig.parts[partId]
    const entry =
      binding.movableEntries.find((e) => e.anchorMode !== 'sub_local' && e.obj.visible) ??
      binding.movableEntries[0]
    if (!entry) {
      this.rig.root.updateMatrixWorld()
      return out.copy(binding.anchorLocal).applyMatrix4(this.rig.root.matrixWorld)
    }
    if (anchorOverride && anchorOverride.partId === partId) {
      this.rig.root.updateMatrixWorld(true)
      out.copy(anchorOverride.localPoint).applyMatrix4(anchorOverride.obj.matrixWorld)
      if (useTargetExplode) {
        this.tmpLerpVec.lerpVectors(
          entry.assembledPosition,
          entry.explodedPosition,
          this.targetExplodeFactor,
        )
        out.add(this.tmpLerpVec).sub(entry.obj.position)
      }
      return out
    }
    if (useTargetExplode) {
      this.tmpLerpVec.lerpVectors(
        entry.assembledPosition,
        entry.explodedPosition,
        this.targetExplodeFactor,
      )
      out.copy(binding.anchorLocal).add(this.tmpLerpVec).sub(entry.baseAssembledPosition)
    } else {
      out.copy(binding.anchorLocal).add(entry.obj.position).sub(entry.baseAssembledPosition)
    }
    this.rig.root.updateMatrixWorld()
    return out.applyMatrix4(this.rig.root.matrixWorld)
  }

  private focusCameraOnPart(
    partId: DesignPartId,
    tight = false,
    anchorOverride?: PickAnchorTarget | null,
  ): void {
    const focusPoint = this.computePartWorldAnchor(
      partId,
      new THREE.Vector3(),
      true,
      anchorOverride,
    )
    this.controlsTargetGoal.copy(focusPoint)
    if (this.controls) {
      const offset = this.activeCamera.position.clone().sub(this.controls.target)
      const curDist = Math.max(offset.length(), this.controls.minDistance)
      const dir = offset.lengthSq() > 1e-6 ? offset.normalize() : new THREE.Vector3(0.7, 0.35, 0.62).normalize()
      const partRadius = this.computePartBoundsRadius(partId, anchorOverride?.obj ?? null)
      const idealTightDist = Math.min(Math.max(partRadius * 2.85, 1.35), 4.8)
      const nextDist = tight
        ? idealTightDist
        : Math.min(curDist, Math.max(partRadius * 4.4, 2.65))
      const clampedDist = Math.max(nextDist, this.controls.minDistance)
      this.cameraTargetPos.copy(focusPoint).addScaledVector(dir, clampedDist)
      this.orthoTargetHalfHeight =
        Math.tan(THREE.MathUtils.degToRad(this.perspectiveCamera.fov * 0.5)) * clampedDist
      this.cameraLerpActive = true
    }
  }

  private setSelectedModule(moduleId: number | null, notify = true): void {
    this.selectedModuleId = moduleId
    for (let i = 0; i < NUM_BATTERY_MODULES; i++) {
      const mat = this.rig.moduleMaterials[i]
      const edge = this.rig.moduleHighlightEdges[i]
      const isSelected = moduleId === i
      if (mat?.uniforms.uSelected) {
        mat.uniforms.uSelected.value = isSelected ? 1.0 : 0.0
      }
      if (edge && edge.material instanceof THREE.LineBasicMaterial) {
        edge.material.color.setHex(isSelected ? 0x38bdf8 : 0xe6edf3)
        edge.material.opacity = isSelected ? 0.95 : 0.32
      }
    }
    if (notify) {
      for (const cb of this.moduleSelectCallbacks) {
        cb(moduleId)
      }
    }
  }

  private setSelectedPart(
    partId: DesignPartId | null,
    notify = true,
    anchorOverride: PickAnchorTarget | null = null,
    tightFocus = false,
  ): void {
    const alreadySelectedSameFromExternal =
      !notify && !tightFocus && partId !== null && this.selectedPartId === partId
    this.selectedPartId = partId
    this.calloutPinnedPartId = partId
    if (!alreadySelectedSameFromExternal) {
      this.pinnedAnchor = anchorOverride
      if (partId !== null) {
        this.focusCameraOnPart(partId, tightFocus, anchorOverride)
      }
    }
    this.visualsDirty = true
    this.refreshPartVisuals()
    if (notify) {
      for (const cb of this.designPartSelectCallbacks) {
        cb(partId)
      }
      const legacyTarget = partId !== null && isLegacyPartId(partId) ? partId : null
      if (legacyTarget !== null || partId === null) {
        for (const cb of this.partSelectCallbacks) {
          cb(legacyTarget)
        }
      }
    }
  }

  private refreshModuleVisuals(
    isolating: boolean,
    swapActive: boolean,
    swapEnvelope: number,
    faultActive: boolean,
    faultEnvelope: number,
  ): void {
    const packStatus = this.partStatuses.battery_pack ?? 'NOMINAL'
    const packVisible = this.partVisibilityOverrides.get('battery_pack') !== false
    const packCategoryDimmed =
      this.focusedCategory !== null && this.focusedCategory !== 'energy_charging'
    const packSwapPulse = swapActive && this.swapHighlightPartId === 'battery_pack'
    const packFaultPulse = faultActive && this.faultPulsePartId === 'battery_pack'
    const effectiveHover = this.hoveredPartId ?? this.externalHoveredPartId
    const packHoveredAll =
      effectiveHover === 'battery_pack' && this.hoveredModuleId === null

    for (let i = 0; i < this.rig.moduleMaterials.length; i++) {
      const mat = this.rig.moduleMaterials[i]
      if (mat.uniforms.uHealthColor) {
        (mat.uniforms.uHealthColor.value as THREE.Color).setHex(
          packFaultPulse ? 0xef4444 : HEALTH_COLORS_HEX[packStatus],
        )
      }
      if (mat.uniforms.uDimmed) {
        const isolatedDim = isolating && this.isolatedPartId !== 'battery_pack' ? 1.0 : 0.0
        const categoryDim = packCategoryDimmed ? 0.91 : 0.0
        mat.uniforms.uDimmed.value = Math.max(isolatedDim, categoryDim)
      }
      if (mat.uniforms.uSelected && this.selectedModuleId === null) {
        const seqPackPulse = this.sequenceHighlightSet.has('battery_pack') ? 0.65 : 0.0
        mat.uniforms.uSelected.value = packFaultPulse
          ? Math.min(1.0, faultEnvelope * 1.45)
          : packSwapPulse
            ? Math.min(1.0, swapEnvelope * 1.4)
            : seqPackPulse
      }
      if (mat.uniforms.uHovered) {
        mat.uniforms.uHovered.value =
          this.hoveredModuleId === i ? 1.0 : packHoveredAll ? 0.65 : 0.0
      }
    }
    for (let i = 0; i < this.rig.moduleHighlightEdges.length; i++) {
      const modEdge = this.rig.moduleHighlightEdges[i]
      modEdge.visible = packVisible && (!isolating || this.isolatedPartId === 'battery_pack')
      if (modEdge.material instanceof THREE.LineBasicMaterial) {
        const isModSelected = this.selectedModuleId === i
        const isModHovered = this.hoveredModuleId === i || packHoveredAll
        const isSeqPack = this.sequenceHighlightSet.has('battery_pack')
        if (packFaultPulse) {
          modEdge.material.color.setHex(0xef4444)
          modEdge.material.opacity = 0.55 + 0.45 * faultEnvelope
        } else if (packSwapPulse) {
          modEdge.material.color.setHex(0x38bdf8)
          modEdge.material.opacity = 0.4 + 0.6 * swapEnvelope
        } else if (packCategoryDimmed) {
          modEdge.material.color.setHex(isModSelected ? 0x38bdf8 : 0xe6edf3)
          modEdge.material.opacity = 0.14
        } else if (isModHovered) {
          modEdge.material.color.setHex(0x7dd3fc)
          modEdge.material.opacity = this.hoveredModuleId === i ? 1.0 : 0.85
        } else if (isModSelected || isSeqPack) {
          modEdge.material.color.setHex(0x38bdf8)
          modEdge.material.opacity = isModSelected ? 0.95 : 0.84
        } else {
          modEdge.material.color.setHex(0xe6edf3)
          modEdge.material.opacity = 0.32
        }
      }
    }
  }

  private applySinglePartVisual(
    partId: DesignPartId,
    isolating: boolean,
    inHealthMode: boolean,
    swapActive: boolean,
    swapEnvelope: number,
    faultActive: boolean,
    faultEnvelope: number,
    pulseWave: number,
    brakeGlowFactor: number,
  ): boolean {
    const binding = this.rig.parts[partId]
    const effectiveHover = this.hoveredPartId ?? this.externalHoveredPartId
    const isSelected = this.selectedPartId === partId
    const isHovered = effectiveHover === partId
    const isSeqHighlight = this.sequenceHighlightSet.has(partId)
    const isSwapTarget = swapActive && this.swapHighlightPartId === partId
    const isFaultTarget = faultActive && this.faultPulsePartId === partId
    const isIsolatedTarget = !isolating || this.isolatedPartId === partId
    const isUserVisible = this.partVisibilityOverrides.get(partId) !== false
    const isCategoryDimmed =
      this.focusedCategory !== null && this.focusedCategory !== binding.category
    const isCategoryHighlighted =
      this.focusedCategory !== null && this.focusedCategory === binding.category

    const status = this.partStatuses[partId] ?? 'NOMINAL'
    const stress = this.partStress[partId] ?? 0.0

    const meshVisible = isIsolatedTarget && isUserVisible
    for (const mesh of binding.pickMeshes) {
      mesh.visible = meshVisible
    }

    if (partId === 'hv_busbar_harness') {
      for (const flowMat of this.rig.energyFlowMaterials) {
        flowMat.visible = meshVisible && !isCategoryDimmed
      }
    } else if (partId === 'cooling_loop') {
      const showLiquid = (this.partSpecs.cooling_loop ?? 'dual_loop_liquid') !== 'air_cooled'
      for (const flowMat of this.rig.specHooks.coolantFlowMaterials) {
        flowMat.visible = meshVisible && showLiquid && !isCategoryDimmed
      }
    }

    const edgeHex = isFaultTarget
      ? 0xef4444
      : isHovered
        ? 0x7dd3fc
        : isSwapTarget || isSelected || isSeqHighlight || isCategoryHighlighted
          ? 0x38bdf8
          : HEALTH_COLORS_HEX[status]
    const edgeOpacity = !meshVisible
      ? 0.0
      : !isIsolatedTarget || isCategoryDimmed
        ? 0.14
        : isFaultTarget
          ? 0.6 + 0.4 * faultEnvelope
          : isSwapTarget
            ? 0.55 + 0.45 * swapEnvelope
            : isHovered
              ? 1.0
              : isSelected || isSeqHighlight
                ? 0.96
                : isCategoryHighlighted
                  ? 0.85
                  : status === 'NOMINAL'
                    ? 0.52
                    : 0.88
    for (const edge of binding.edges) {
      edge.visible = meshVisible
      if (edge.material instanceof THREE.LineBasicMaterial) {
        edge.material.color.setHex(!isIsolatedTarget || isCategoryDimmed ? 0x475569 : edgeHex)
        edge.material.opacity = edgeOpacity
      }
    }

    if (partId === 'bms_controller') {
      this.rig.specHooks.bmsLedMat.color.setHex(HEALTH_COLORS_HEX[status])
      this.rig.specHooks.bmsLedMat.emissive.setHex(HEALTH_COLORS_HEX[status])
      this.rig.specHooks.bmsLedMat.emissiveIntensity =
        status === 'CRITICAL' ? 0.5 + 0.5 * pulseWave : 0.75
      this.rig.specHooks.bmsLedMat.transparent = isCategoryDimmed
      this.rig.specHooks.bmsLedMat.opacity = isCategoryDimmed ? 0.20 : 1.0
    } else if (partId === 'ccs2_charge_port') {
      this.rig.specHooks.ccs2LedMat.transparent = isCategoryDimmed
      this.rig.specHooks.ccs2LedMat.opacity = isCategoryDimmed ? 0.20 : 1.0
      if (this.targetIsCharging) {
        this.rig.specHooks.ccs2LedMat.emissive.setHex(
          this.targetChargingThrottled ? 0xf59e0b : 0x10b981,
        )
        this.rig.specHooks.ccs2LedMat.emissiveIntensity = 0.50 + 0.50 * pulseWave
      } else {
        this.rig.specHooks.ccs2LedMat.emissive.setHex(0x38bdf8)
        this.rig.specHooks.ccs2LedMat.emissiveIntensity = isSwapTarget
          ? 0.65 + 0.35 * swapEnvelope
          : 0.72
      }
    }

    const isThermalHighlightTarget =
      !inHealthMode &&
      this.thermalOverlayEnabled &&
      !isCategoryDimmed &&
      isIsolatedTarget &&
      !(isFaultTarget || isSwapTarget || status === 'CRITICAL')

    const emissiveHex = isFaultTarget
      ? 0xef4444
      : isSwapTarget || isSelected || isHovered || isSeqHighlight
        ? 0x38bdf8
        : partId === 'brake_system' && !inHealthMode && brakeGlowFactor > 0.05
          ? brakeGlowFactor > 0.55
            ? 0xef4444
            : 0xf59e0b
          : HEALTH_COLORS_HEX[status]

    const emissiveStrength = !meshVisible || isCategoryDimmed
      ? 0.0
      : isFaultTarget
        ? 0.28 + 0.52 * faultEnvelope
        : isSwapTarget
          ? 0.25 + 0.65 * swapEnvelope
          : inHealthMode && binding.isLegacyPart
            ? status === 'CRITICAL'
              ? 0.35 + 0.35 * pulseWave
              : status === 'DEGRADED'
                ? 0.28
                : status === 'ELEVATED'
                  ? 0.18
                  : isHovered
                    ? 0.06
                    : isSelected || isSeqHighlight
                      ? 0.08
                      : 0.04
            : partId === 'brake_system' && !inHealthMode && !this.thermalOverlayEnabled && brakeGlowFactor > 0.05
              ? 0.18 + 0.62 * brakeGlowFactor
              : status === 'CRITICAL'
                ? 0.24 + 0.20 * pulseWave
                : isHovered
                  ? 0.035
                  : isSelected || isSeqHighlight
                    ? 0.045
                    : isCategoryHighlighted
                      ? 0.08
                      : stress * 0.09

    for (const mat of binding.solidMaterials) {
      if (typeof mat.userData.baseRoughness !== 'number') {
        mat.userData.baseRoughness = mat.roughness
      }
      if (typeof mat.userData.baseEnvMapIntensity !== 'number') {
        mat.userData.baseEnvMapIntensity = mat.envMapIntensity
      }
      const baseRoughness = mat.userData.baseRoughness as number
      const baseEnvIntensity = mat.userData.baseEnvMapIntensity as number

      if (inHealthMode && binding.isLegacyPart && isIsolatedTarget && partId !== 'hv_busbar_harness') {
        mat.color.setHex(HEALTH_SOLID_HEX[status])
      } else {
        const baseHex = mat.userData.baseColorHex
        if (typeof baseHex === 'number') {
          mat.color.setHex(baseHex)
        }
      }
      if (emissiveStrength <= 0.0005 && typeof mat.userData.baseEmissiveHex === 'number') {
        mat.emissive.setHex(mat.userData.baseEmissiveHex)
      } else {
        mat.emissive.setHex(emissiveHex)
      }
      mat.emissiveIntensity = emissiveStrength

      if (!isCategoryDimmed && (isHovered || isSelected || isSeqHighlight)) {
        mat.roughness = isHovered
          ? Math.max(0.14, baseRoughness * 0.62)
          : Math.max(0.18, baseRoughness * 0.78)
        mat.envMapIntensity = isHovered
          ? Math.min(2.6, Math.max(baseEnvIntensity * 1.45, baseEnvIntensity + 0.55))
          : Math.min(2.1, Math.max(baseEnvIntensity * 1.25, baseEnvIntensity + 0.3))
      } else {
        mat.roughness = baseRoughness
        mat.envMapIntensity = baseEnvIntensity
      }

      if (isThermalHighlightTarget) {
        const role = mat.userData.thermalRole
        if (role === 'brake_rotor') {
          applySubtleThermalHeatmapTint(mat, this.displayedBrakeTempC, {
            onsetTempC: 45,
            criticalTempC: 205,
            maxAlbedoMix: 0.52,
            maxEmissive: 0.56,
            simTimeS: this.simClockS,
          })
        } else if (role === 'brake_caliper') {
          applySubtleThermalHeatmapTint(mat, this.displayedBrakeTempC, {
            onsetTempC: 55,
            criticalTempC: 215,
            maxAlbedoMix: 0.22,
            maxEmissive: 0.16,
            simTimeS: this.simClockS,
          })
        } else if (role === 'edu_housing') {
          applySubtleThermalHeatmapTint(mat, this.displayedMotorTempC, {
            onsetTempC: 30,
            criticalTempC: 115,
            maxAlbedoMix: 0.34,
            maxEmissive: 0.24,
            coolBaselineMix: 0.05,
            simTimeS: this.simClockS,
          })
        } else if (role === 'edu_stator') {
          applySubtleThermalHeatmapTint(mat, this.displayedMotorTempC, {
            onsetTempC: 34,
            criticalTempC: 120,
            maxAlbedoMix: 0.4,
            maxEmissive: 0.3,
            simTimeS: this.simClockS,
          })
        } else if (role === 'gearbox') {
          applySubtleThermalHeatmapTint(mat, this.displayedGearboxTempC, {
            onsetTempC: 30,
            criticalTempC: 110,
            maxAlbedoMix: 0.32,
            maxEmissive: 0.22,
            coolBaselineMix: 0.04,
            simTimeS: this.simClockS,
          })
        }
      }

      if (isCategoryDimmed) {
        mat.transparent = true
        mat.opacity = 0.20
        mat.depthWrite = false
      } else {
        const baseTransparent = Boolean(mat.userData.baseTransparent)
        const baseOpacity =
          typeof mat.userData.baseOpacity === 'number' ? mat.userData.baseOpacity : 1.0
        const baseDepthWrite =
          typeof mat.userData.baseDepthWrite === 'boolean' ? mat.userData.baseDepthWrite : true
        mat.transparent = baseTransparent
        mat.opacity = baseOpacity
        mat.depthWrite = baseDepthWrite
      }
    }

    return (
      isFaultTarget ||
      isSwapTarget ||
      status === 'CRITICAL' ||
      (partId === 'ccs2_charge_port' && this.targetIsCharging) ||
      (!inHealthMode &&
        this.thermalOverlayEnabled &&
        (partId === 'brake_system' || partId === 'pmsm_motor' || partId === 'reduction_gearbox')) ||
      (partId === 'brake_system' && !inHealthMode && brakeGlowFactor > 0.05)
    )
  }

  private getSwapEnvelope(swapActive: boolean): number {
    if (!swapActive) return 0.0
    return (
      Math.sin((1.0 - this.swapHighlightRemainingS / SWAP_HIGHLIGHT_DURATION_S) * Math.PI) *
      (0.7 + 0.3 * Math.cos((SWAP_HIGHLIGHT_DURATION_S - this.swapHighlightRemainingS) * 24.0))
    )
  }

  private getFaultPulseEnvelope(faultActive: boolean): number {
    if (!faultActive) return 0.0
    const progress = 1.0 - this.faultPulseRemainingS / FAULT_PULSE_DURATION_S
    const decay = Math.sin(progress * Math.PI)
    const beat = 0.55 + 0.45 * Math.sin(progress * Math.PI * 6.0)
    return Math.min(1.0, Math.max(0.0, decay * beat * 1.15))
  }

  private refreshPartVisuals(): void {
    const isolating = this.isolatedPartId !== null
    const inHealthMode = this.displayMode === 'health'
    if (!inHealthMode) {
      this.syncSpecVisuals()
    } else {
      this.syncDrivetrainLayout()
    }
    const swapActive =
      this.swapHighlightPartId !== null && this.swapHighlightRemainingS > 0.0
    const swapEnvelope = this.getSwapEnvelope(swapActive)
    const faultActive =
      this.faultPulsePartId !== null && this.faultPulseRemainingS > 0.0
    const faultEnvelope = this.getFaultPulseEnvelope(faultActive)
    const pulseWave = 0.5 + 0.5 * Math.sin(this.simClockS * 6.0)
    const brakeGlowFactor = Math.min(Math.max((this.displayedBrakeTempC - 65.0) / 140.0, 0.0), 1.0)

    this.hasAnimatedModulePulse =
      (swapActive && this.swapHighlightPartId === 'battery_pack') ||
      (faultActive && this.faultPulsePartId === 'battery_pack')
    this.refreshModuleVisuals(isolating, swapActive, swapEnvelope, faultActive, faultEnvelope)

    this.animatedPartIds.length = 0
    for (let i = 0; i < this.cachedPartIds.length; i++) {
      const partId = this.cachedPartIds[i]
      if (
        this.applySinglePartVisual(
          partId,
          isolating,
          inHealthMode,
          swapActive,
          swapEnvelope,
          faultActive,
          faultEnvelope,
          pulseWave,
          brakeGlowFactor,
        )
      ) {
        this.animatedPartIds.push(partId)
      }
    }

    this.visualsDirty = false
  }

  private refreshAnimatedPartVisuals(): void {
    if (!this.hasAnimatedModulePulse && this.animatedPartIds.length === 0) {
      return
    }
    const isolating = this.isolatedPartId !== null
    const inHealthMode = this.displayMode === 'health'
    const swapActive =
      this.swapHighlightPartId !== null && this.swapHighlightRemainingS > 0.0
    const swapEnvelope = this.getSwapEnvelope(swapActive)
    const faultActive =
      this.faultPulsePartId !== null && this.faultPulseRemainingS > 0.0
    const faultEnvelope = this.getFaultPulseEnvelope(faultActive)
    const pulseWave = 0.5 + 0.5 * Math.sin(this.simClockS * 6.0)
    const brakeGlowFactor = Math.min(Math.max((this.displayedBrakeTempC - 65.0) / 140.0, 0.0), 1.0)

    if (this.hasAnimatedModulePulse) {
      this.refreshModuleVisuals(isolating, swapActive, swapEnvelope, faultActive, faultEnvelope)
    }
    for (let i = 0; i < this.animatedPartIds.length; i++) {
      this.applySinglePartVisual(
        this.animatedPartIds[i],
        isolating,
        inHealthMode,
        swapActive,
        swapEnvelope,
        faultActive,
        faultEnvelope,
        pulseWave,
        brakeGlowFactor,
      )
    }
  }

  private syncDomRectCache(): boolean {
    const dom = this.renderer?.domElement
    if (!dom) return false
    if (this.domRectDirty) {
      const rect = dom.getBoundingClientRect()
      this.domRectLeft = rect.left
      this.domRectTop = rect.top
      this.domRectWidth = Math.max(1, rect.width)
      this.domRectHeight = Math.max(1, rect.height)
      this.domRectDirty = false
    }
    return true
  }

  private pickTargetAtClient(
    clientX: number,
    clientY: number,
  ): {
    moduleId: number | null
    partId: DesignPartId | null
    anchor: PickAnchorTarget | null
  } {
    if (!this.syncDomRectCache()) {
      return { moduleId: null, partId: null, anchor: null }
    }
    this.pointerNdc.x = ((clientX - this.domRectLeft) / this.domRectWidth) * 2 - 1
    this.pointerNdc.y = -((clientY - this.domRectTop) / this.domRectHeight) * 2 + 1
    this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera)
    const hits = this.raycaster.intersectObjects(this.rig.pickableMeshes, false)
    const first = hits.find(
      (hit) =>
        isObjectChainVisible(hit.object) &&
        (!this.sectionCutState.enabled ||
          this.sectionClipPlane.distanceToPoint(hit.point) >= -1e-4),
    )
    if (!first) return { moduleId: null, partId: null, anchor: null }
    const rawMod = first.object.userData.moduleId
    const rawPart = first.object.userData.partId
    const moduleId = typeof rawMod === 'number' ? rawMod : null
    const partId = typeof rawPart === 'string' ? (rawPart as DesignPartId) : null
    const anchor =
      partId !== null ? this.buildAnchorTarget(partId, moduleId, first.object, first.point) : null
    return { moduleId, partId, anchor }
  }

  private handlePointerDown(e: PointerEvent): void {
    const dom = this.renderer?.domElement
    if (e.button === 0) {
      this.pointerDownPos.set(e.clientX, e.clientY)
      this.isOrbitDragging = true
      if (dom) dom.style.cursor = 'grabbing'
    } else if (e.button === 2) {
      this.rightPointerDownPos.set(e.clientX, e.clientY)
      this.isOrbitDragging = true
      if (dom) dom.style.cursor = 'grabbing'
    } else if (e.button === 1) {
      this.isOrbitDragging = true
      if (dom) dom.style.cursor = 'grabbing'
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    this.isOrbitDragging = false
    if (e.button !== 0) {
      if (this.benchPartId === null && this.isPointerInside) {
        this.pendingPointerClientX = e.clientX
        this.pendingPointerClientY = e.clientY
        this.updateHoverFromPointer(performance.now())
      } else {
        const dom = this.renderer?.domElement
        if (dom) dom.style.cursor = 'grab'
      }
      return
    }
    if (this.benchPartId !== null) {
      const dom = this.renderer?.domElement
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y)
      if (dist <= 5 && this.syncDomRectCache()) {
        const ndcX = ((e.clientX - this.domRectLeft) / this.domRectWidth) * 2 - 1
        const ndcY = -((e.clientY - this.domRectTop) / this.domRectHeight) * 2 + 1
        const selected = this.bench.handlePointerClick(ndcX, ndcY, this.activeCamera, false)
        for (const cb of this.benchSubPartChangeCallbacks) cb(selected)
        if (dom) dom.style.cursor = selected ? 'pointer' : 'grab'
      } else if (dom) {
        dom.style.cursor = 'grab'
      }
      return
    }
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y)
    if (dist > 5) {
      this.pendingPointerClientX = e.clientX
      this.pendingPointerClientY = e.clientY
      this.updateHoverFromPointer(performance.now())
      return
    }
    const { moduleId, partId, anchor } = this.pickTargetAtClient(e.clientX, e.clientY)
    if (this.openingSequence.isActive() && (moduleId !== null || partId !== null)) {
      this.cancelOpeningSequence(false)
    }
    this.setSelectedModule(moduleId, true)
    if (partId !== null) {
      this.setSelectedPart(partId, true, anchor, false)
    } else if (this.calloutPinnedPartId !== null) {
      this.dismissCallout()
    }
    const dom = this.renderer?.domElement
    if (dom) dom.style.cursor = partId !== null ? 'pointer' : 'grab'
  }

  private handleDblClick(e: MouseEvent): void {
    if (this.benchPartId !== null) return
    const { partId, anchor } = this.pickTargetAtClient(e.clientX, e.clientY)
    if (partId === null) return
    if (this.openingSequence.isActive()) {
      this.cancelOpeningSequence(false)
    }
    this.pinnedAnchor = anchor
    this.selectedPartId = partId
    this.visualsDirty = true
    this.refreshPartVisuals()
    for (const cb of this.designPartSelectCallbacks) cb(partId)
    const legacyTarget = isLegacyPartId(partId) ? partId : null
    for (const cb of this.partSelectCallbacks) cb(legacyTarget)
    for (const cb of this.benchOpenRequestCallbacks) {
      cb(partId)
    }
  }

  private handleContextMenu(e: MouseEvent): void {
    e.preventDefault()
    if (!this.syncDomRectCache() || this.contextMenuCallbacks.size === 0) return

    const panDist = Math.hypot(
      e.clientX - this.rightPointerDownPos.x,
      e.clientY - this.rightPointerDownPos.y,
    )
    if (panDist > 5) return

    const viewportX = e.clientX - this.domRectLeft
    const viewportY = e.clientY - this.domRectTop

    if (this.benchPartId !== null) {
      const binding = this.rig.parts[this.benchPartId]
      const req: ViewportContextMenuRequest = {
        partId: this.benchPartId,
        partName: binding?.name ?? this.benchPartId,
        category: binding?.category ?? null,
        moduleId: null,
        viewportX,
        viewportY,
        viewportWidth: this.width,
        viewportHeight: this.height,
        xRayEnabled: this.isBodyXRayEnabled(),
        inBenchMode: true,
      }
      for (const cb of this.contextMenuCallbacks) cb(req)
      return
    }

    const { partId, moduleId, anchor } = this.pickTargetAtClient(e.clientX, e.clientY)
    this.contextAnchor = anchor
    if (partId !== null) {
      if (this.openingSequence.isActive()) {
        this.cancelOpeningSequence(false)
      }
      if (this.hoveredPartId !== partId || this.hoveredModuleId !== moduleId) {
        this.hoveredPartId = partId
        this.hoveredModuleId = moduleId
        this.hoveredAnchor = anchor
        this.visualsDirty = true
        this.refreshPartVisuals()
      }
    }
    const binding = partId !== null ? this.rig.parts[partId] : null
    const req: ViewportContextMenuRequest = {
      partId,
      partName: binding ? binding.name : null,
      category: binding ? binding.category : null,
      moduleId,
      viewportX,
      viewportY,
      viewportWidth: this.width,
      viewportHeight: this.height,
      xRayEnabled: this.isBodyXRayEnabled(),
      inBenchMode: false,
    }
    for (const cb of this.contextMenuCallbacks) cb(req)
  }

  private handlePointerMove(e: PointerEvent): void {
    const dom = this.renderer?.domElement
    if ((e.buttons & 7) !== 0) {
      this.isOrbitDragging = true
      this.pointerDirty = false
      if (dom && dom.style.cursor !== 'grabbing') {
        dom.style.cursor = 'grabbing'
      }
      return
    }
    if (this.isOrbitDragging) {
      this.isOrbitDragging = false
    }
    if (this.benchPartId !== null) {
      if (this.syncDomRectCache()) {
        const ndcX = ((e.clientX - this.domRectLeft) / this.domRectWidth) * 2 - 1
        const ndcY = -((e.clientY - this.domRectTop) / this.domRectHeight) * 2 + 1
        const hit = this.bench.handlePointerMove(ndcX, ndcY, this.activeCamera)
        if (dom) dom.style.cursor = hit ? 'pointer' : 'grab'
      } else if (dom && dom.style.cursor !== 'grab') {
        dom.style.cursor = 'grab'
      }
      return
    }
    this.pendingPointerClientX = e.clientX
    this.pendingPointerClientY = e.clientY
    const nowMs = performance.now()
    if (
      !this.calloutHoverLocked &&
      nowMs - this.lastHoverRaycastMs >= HOVER_RAYCAST_INTERVAL_MS
    ) {
      this.pointerDirty = false
      this.updateHoverFromPointer(nowMs)
    } else {
      this.pointerDirty = true
    }
  }

  private handlePointerLeave(): void {
    this.pointerDirty = false
    this.isOrbitDragging = false
    const dom = this.renderer?.domElement
    if (dom) {
      dom.style.cursor = 'grab'
    }
    if (this.calloutHoverLocked || this.benchPartId !== null) {
      return
    }
    if (this.hoveredPartId !== null || this.hoveredModuleId !== null) {
      this.hoveredPartId = null
      this.hoveredModuleId = null
      this.hoveredAnchor = null
      this.visualsDirty = true
      for (const cb of this.designPartHoverCallbacks) cb(null)
      for (const cb of this.partHoverCallbacks) cb(null)
    }
  }

  private updateHoverFromPointer(nowMs = performance.now()): void {
    this.lastHoverRaycastMs = nowMs
    const dom = this.renderer?.domElement
    if (!dom) return
    if (this.isOrbitDragging) {
      if (dom.style.cursor !== 'grabbing') dom.style.cursor = 'grabbing'
      return
    }
    if (this.benchPartId !== null) {
      if (dom.style.cursor !== 'grab') dom.style.cursor = 'grab'
      return
    }
    if (this.calloutHoverLocked) return
    const { partId, moduleId, anchor } = this.pickTargetAtClient(
      this.pendingPointerClientX,
      this.pendingPointerClientY,
    )
    const nextCursor = partId !== null ? 'pointer' : 'grab'
    if (dom.style.cursor !== nextCursor) {
      dom.style.cursor = nextCursor
    }
    this.hoveredAnchor = anchor
    const partChanged = partId !== this.hoveredPartId
    const moduleChanged = moduleId !== this.hoveredModuleId
    if (partChanged || moduleChanged) {
      this.hoveredPartId = partId
      this.hoveredModuleId = moduleId
      this.visualsDirty = true
      if (partChanged) {
        for (const cb of this.designPartHoverCallbacks) {
          cb(partId)
        }
        const legacyTarget = partId !== null && isLegacyPartId(partId) ? partId : null
        for (const cb of this.partHoverCallbacks) {
          cb(legacyTarget)
        }
      }
    }
  }

  private updateEnvironmentEffects(dt: number): void {
    const rainActive = this.targetPrecipitationMmh > 2.0
    this.rainLines.visible = rainActive
    if (rainActive) {
      const fallSpeed = 4.2 + Math.min(this.targetPrecipitationMmh, 80.0) * 0.04
      const windX = Math.cos((this.targetWindHeadingDeg * Math.PI) / 180.0) * (this.targetWindSpeedKmh / 36.0)
      for (let i = 0; i < RAIN_STREAK_COUNT; i++) {
        const idx = i * 6
        this.rainPositions[idx] -= windX * dt
        this.rainPositions[idx + 1] -= fallSpeed * dt
        this.rainPositions[idx + 3] = this.rainPositions[idx] - windX * 0.04 - 0.02
        this.rainPositions[idx + 4] = this.rainPositions[idx + 1] - 0.24
        if (this.rainPositions[idx + 1] < 0.05) {
          const rx = (((i * 73 + Math.floor(this.simClockS * 17)) % 100) / 100 - 0.5) * 7.5
          this.rainPositions[idx] = rx
          this.rainPositions[idx + 1] = 3.5
          this.rainPositions[idx + 3] = rx - 0.02
          this.rainPositions[idx + 4] = 3.26
        }
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true
    }

    const windActive = Math.abs(this.targetWindSpeedKmh) >= 12.0
    this.windLines.visible = windActive
    if (windActive) {
      const effWindMps =
        (this.targetWindSpeedKmh / 3.6) * Math.cos((this.targetWindHeadingDeg * Math.PI) / 180.0)
      const streamSpeed = Math.sign(effWindMps || 1.0) * (1.8 + Math.abs(effWindMps) * 0.35)
      for (let i = 0; i < WIND_STREAM_COUNT; i++) {
        const idx = i * 6
        this.windPositions[idx] -= streamSpeed * dt
        if (this.windPositions[idx] < -4.0) this.windPositions[idx] = 4.0
        if (this.windPositions[idx] > 4.0) this.windPositions[idx] = -4.0
        this.windPositions[idx + 3] = this.windPositions[idx] - Math.sign(streamSpeed) * 0.55
      }
      this.windLines.geometry.attributes.position.needsUpdate = true
    }
  }

  private emitCalloutPosition(): void {
    if (this.calloutCallbacks.size === 0 || this.width <= 0 || this.height <= 0) return
    const effectiveHoverPartId = this.hoveredPartId ?? this.externalHoveredPartId
    const isHovered = effectiveHoverPartId !== null
    const targetPartId = effectiveHoverPartId ?? this.calloutPinnedPartId
    if (targetPartId === null || this.partVisibilityOverrides.get(targetPartId) === false) {
      if (this.lastCalloutEmitKey !== 'null') {
        this.lastCalloutEmitKey = 'null'
        for (const cb of this.calloutCallbacks) cb(null)
      }
      return
    }
    const isPinned = this.calloutPinnedPartId === targetPartId
    const activeAnchor =
      this.hoveredPartId === targetPartId && this.hoveredAnchor?.partId === targetPartId
        ? this.hoveredAnchor
        : !isHovered && this.pinnedAnchor?.partId === targetPartId
          ? this.pinnedAnchor
          : null
    const moduleId =
      this.hoveredPartId === targetPartId
        ? this.hoveredModuleId
        : targetPartId === 'battery_pack'
          ? this.selectedModuleId
          : null

    const binding = this.rig.parts[targetPartId]
    this.computePartWorldAnchor(targetPartId, this.tmpAnchorWorld, false, activeAnchor)
    this.tmpProjectVec.copy(this.tmpAnchorWorld).project(this.activeCamera)
    if (this.tmpProjectVec.z > 1.0) {
      if (this.lastCalloutEmitKey !== 'null') {
        this.lastCalloutEmitKey = 'null'
        for (const cb of this.calloutCallbacks) cb(null)
      }
      return
    }
    const x = (this.tmpProjectVec.x * 0.5 + 0.5) * this.width
    const y = (-this.tmpProjectVec.y * 0.5 + 0.5) * this.height
    const emitKey = `${targetPartId}:${isHovered ? 1 : 0}:${isPinned ? 1 : 0}:${moduleId ?? 'n'}:${Math.round(x)}:${Math.round(y)}:${this.width}:${this.height}`
    if (emitKey === this.lastCalloutEmitKey) return
    this.lastCalloutEmitKey = emitKey
    for (const cb of this.calloutCallbacks) {
      cb({
        x,
        y,
        width: this.width,
        height: this.height,
        partId: targetPartId,
        partName: binding.name,
        category: binding.category,
        isLegacyPart: binding.isLegacyPart,
        isHovered,
        isPinned,
        moduleId,
      })
    }
  }

  private stepProportionsMorph(dt: number): boolean {
    if (!this.proportionsDirty) return false

    const morphAlpha = 1.0 - Math.exp(-9.0 * dt)
    const tp = this.targetProportions
    const targetStyleH = styleHeightFactorFor(tp.body_style)
    const targetStyleX = styleOffsetXFor(tp.body_style)
    const targetHeightMm = tp.roof_height_mm ?? tp.height_mm
    const targetTrackWidthMm = tp.track_width_mm ?? BASE_TRACK_WIDTH_MM

    this.displayedLengthMm += (tp.length_mm - this.displayedLengthMm) * morphAlpha
    this.displayedWidthMm += (tp.width_mm - this.displayedWidthMm) * morphAlpha
    this.displayedHeightMm += (targetHeightMm - this.displayedHeightMm) * morphAlpha
    this.displayedWheelbaseMm += (tp.wheelbase_mm - this.displayedWheelbaseMm) * morphAlpha
    this.displayedTrackWidthMm += (targetTrackWidthMm - this.displayedTrackWidthMm) * morphAlpha
    this.displayedClearanceMm += (tp.ground_clearance_mm - this.displayedClearanceMm) * morphAlpha
    this.displayedStyleHeightFactor += (targetStyleH - this.displayedStyleHeightFactor) * morphAlpha
    this.displayedStyleOffsetX += (targetStyleX - this.displayedStyleOffsetX) * morphAlpha

    const lengthScale = this.displayedLengthMm / (BASE_SHELL_LENGTH_M * 1000.0)
    const widthScale = this.displayedWidthMm / (BASE_SHELL_WIDTH_M * 1000.0)
    const cabinHeightScale =
      (this.displayedHeightMm / (BASE_SHELL_HEIGHT_M * 1000.0)) * this.displayedStyleHeightFactor
    const axleDeltaX = (this.displayedWheelbaseMm / 1000.0) * 0.5 - BASE_AXLE_HALF_X
    const overhangDeltaX = (lengthScale - 1.0) * 1.92
    const rideHeightDelta = ((this.displayedClearanceMm - BASE_CLEARANCE_MM) / 1000.0) * 1.35
    const trackDeltaZ = (this.displayedTrackWidthMm / 1000.0) * 0.5 - 0.79
    const packScaleX = 1.0 + axleDeltaX * 0.45

    const transform: ProportionTransform = {
      lengthScale,
      widthScale,
      cabinHeightScale,
      cabinOffsetX: this.displayedStyleOffsetX,
      axleDeltaX,
      overhangDeltaX,
      rideHeightDelta,
      trackDeltaZ,
      packScaleX,
      bodyStyle: tp.body_style,
      rawLengthMm: this.displayedLengthMm,
      rawWidthMm: this.displayedWidthMm,
      rawHeightMm: this.displayedHeightMm,
      rawClearanceMm: this.displayedClearanceMm,
      rawTrackWidthMm: this.displayedTrackWidthMm,
    }
    applyProportionTransformToRig(this.rig, transform)

    const converged =
      Math.abs(tp.length_mm - this.displayedLengthMm) < 0.25 &&
      Math.abs(tp.width_mm - this.displayedWidthMm) < 0.25 &&
      Math.abs(targetHeightMm - this.displayedHeightMm) < 0.25 &&
      Math.abs(tp.wheelbase_mm - this.displayedWheelbaseMm) < 0.25 &&
      Math.abs(targetTrackWidthMm - this.displayedTrackWidthMm) < 0.25 &&
      Math.abs(tp.ground_clearance_mm - this.displayedClearanceMm) < 0.1 &&
      Math.abs(targetStyleH - this.displayedStyleHeightFactor) < 0.0005

    if (converged) {
      this.displayedLengthMm = tp.length_mm
      this.displayedWidthMm = tp.width_mm
      this.displayedHeightMm = targetHeightMm
      this.displayedWheelbaseMm = tp.wheelbase_mm
      this.displayedTrackWidthMm = targetTrackWidthMm
      this.displayedClearanceMm = tp.ground_clearance_mm
      this.displayedStyleHeightFactor = targetStyleH
      this.displayedStyleOffsetX = targetStyleX
      this.proportionsDirty = false
    }

    return true
  }

  private renderFrame(dt: number): void {
    if (!this.renderer || !this.controls) return

    this.simClockS += dt
    const smoothAlpha = 1.0 - Math.exp(-12.0 * dt)

    this.displayedFaultIntensity +=
      (this.targetFaultIntensity - this.displayedFaultIntensity) * smoothAlpha
    this.displayedSpeedMps += (this.targetSpeedMps - this.displayedSpeedMps) * smoothAlpha
    this.displayedMotorRpm += (this.targetMotorRpm - this.displayedMotorRpm) * smoothAlpha
    this.displayedBrakeTempC += (this.targetBrakeTempC - this.displayedBrakeTempC) * smoothAlpha
    this.displayedMotorTempC += (this.targetMotorTempC - this.displayedMotorTempC) * smoothAlpha
    this.displayedGearboxTempC += (this.targetGearboxTempC - this.displayedGearboxTempC) * smoothAlpha
    this.displayedFlowPowerKw += (this.targetFlowPowerKw - this.displayedFlowPowerKw) * smoothAlpha
    this.displayedChargingPowerKw +=
      (this.targetChargingPowerKw - this.displayedChargingPowerKw) * smoothAlpha

    for (let i = 0; i < NUM_BATTERY_MODULES; i++) {
      this.displayedTempsC[i] += (this.targetTempsC[i] - this.displayedTempsC[i]) * smoothAlpha
    }

    const dutyNorm = Math.min(Math.max(this.targetPumpDutyPct / 100.0, 0.0), 1.0)
    const rawFlowNorm = Math.min(this.displayedFlowPowerKw / 75.0, 1.0)
    const normalizedFlow =
      this.displayedFlowPowerKw > 0.2 ? Math.max(rawFlowNorm, 0.16) : 0.0
    const dirSign = this.targetIsRegen ? -1.0 : 1.0
    const flowRate = 0.65 + 2.4 * normalizedFlow
    this.flowPhase = (this.flowPhase + dirSign * flowRate * dt) % 100.0
    this.coolantPhase = (this.coolantPhase + (0.4 + 2.8 * dutyNorm) * dt) % 100.0

    if (this.benchPartId !== null) {
      this.rainLines.visible = false
      this.windLines.visible = false
      const showcaseRes = this.showcaseReel.isActive() ? this.showcaseReel.advance(dt) : null
      if (showcaseRes) {
        for (const cue of showcaseRes.triggeredCues) {
          for (const cb of this.showcaseCueCallbacks) cb(cue)
        }
        const scEval = showcaseRes.evalRes
        if (scEval.active) {
          this.cameraLerpActive = false
          this.autoOrbitEnabled = false
          if (scEval.sectionCut.enabled || this.showcaseHadSectionCut) {
            this.sectionCutState = { ...scEval.sectionCut }
            this.showcaseHadSectionCut = scEval.sectionCut.enabled
          }
          if (scEval.isBenchBeat) {
            this.bench.setInternalExplodeFactor(scEval.internalExplodeFactor)
            const aspect = this.width / Math.max(1, this.height)
            const pose = this.bench.getFramingPose('iso', aspect, this.perspectiveCamera.fov)
            const baseDist = pose.position.distanceTo(pose.target)
            const dist = Math.max(baseDist * scEval.benchDistanceScale, 0.25)
            const horizDist = dist * Math.cos(scEval.benchElevation)
            const prevDamp = this.controls.enableDamping
            this.controls.enableDamping = false
            this.activeCamera.position.set(
              pose.target.x + Math.cos(scEval.benchAzimuthRad) * horizDist,
              pose.target.y + Math.sin(scEval.benchElevation) * dist,
              pose.target.z + Math.sin(scEval.benchAzimuthRad) * horizDist,
            )
            this.controls.target.copy(pose.target)
            this.controls.update()
            this.controls.enableDamping = prevDamp
          }
          this.emitShowcaseState(scEval)
        }
      }

      if (this.cameraLerpActive && !showcaseRes?.evalRes.active) {
        const camAlpha = 1.0 - Math.exp(-9.5 * dt)
        this.activeCamera.position.lerp(this.cameraTargetPos, camAlpha)
        this.controls.target.lerp(this.controlsTargetGoal, camAlpha)
        if (this.projectionMode === 'orthographic') {
          this.orthoBaseHalfHeight +=
            (this.orthoTargetHalfHeight - this.orthoBaseHalfHeight) * camAlpha
          this.orthographicCamera.zoom += (1.0 - this.orthographicCamera.zoom) * camAlpha
          this.updateCameraProjections()
        }
        if (
          this.activeCamera.position.distanceTo(this.cameraTargetPos) < 0.008 &&
          this.controls.target.distanceTo(this.controlsTargetGoal) < 0.008 &&
          (this.projectionMode !== 'orthographic' ||
            (Math.abs(this.orthoBaseHalfHeight - this.orthoTargetHalfHeight) < 0.005 &&
              Math.abs(this.orthographicCamera.zoom - 1.0) < 0.005))
        ) {
          this.activeCamera.position.copy(this.cameraTargetPos)
          this.controls.target.copy(this.controlsTargetGoal)
          if (this.projectionMode === 'orthographic') {
            this.orthoBaseHalfHeight = this.orthoTargetHalfHeight
            this.orthographicCamera.zoom = 1.0
            this.updateCameraProjections()
          }
          this.cameraLerpActive = false
        }
      }

    if (showcaseRes?.evalRes.active) {
      this.controls.autoRotate = false
    } else {
      this.controls.autoRotateSpeed = 0.9
      this.controls.autoRotate = this.autoOrbitEnabled && !this.cameraLerpActive
      this.controls.update()
    }
      this.bench.update(this.activeCamera, this.controls.target, {
        dt,
        simTimeS: this.simClockS,
        speedMps: this.displayedSpeedMps,
        motorRpm: this.displayedMotorRpm,
        pumpDutyPct: this.targetPumpDutyPct,
        flowPhase: this.flowPhase,
        flowIntensity: normalizedFlow,
        isRegen: this.targetIsRegen,
        coolantPhase: this.coolantPhase,
        coolantIntensity: dutyNorm,
        thermalOverlayEnabled: this.thermalOverlayEnabled,
        displayMode: this.displayMode,
        faultIntensity: this.displayedFaultIntensity,
        moduleTempsC: this.displayedTempsC,
        brakeTempC: this.displayedBrakeTempC,
        motorTempC: this.displayedMotorTempC,
        gearboxTempC: this.displayedGearboxTempC,
        partStatuses: this.partStatuses,
      })
      this.updateSectionClipPlaneAndReticle()

      this.renderer.setScissorTest(false)
      this.renderer.setViewport(0, 0, this.width, this.height)
      this.renderer.clear()
      this.renderer.render(this.scene, this.activeCamera)

      const gizmoX = Math.max(0, this.width - GIZMO_SIZE_PX - GIZMO_MARGIN_PX)
      const gizmoY = GIZMO_MARGIN_PX
      this.gizmoCamera.position
        .copy(this.activeCamera.position)
        .sub(this.controls.target)
        .normalize()
        .multiplyScalar(3.4)
      this.gizmoCamera.lookAt(0, 0, 0)

      this.renderer.setScissorTest(true)
      this.renderer.setViewport(gizmoX, gizmoY, GIZMO_SIZE_PX, GIZMO_SIZE_PX)
      this.renderer.setScissor(gizmoX, gizmoY, GIZMO_SIZE_PX, GIZMO_SIZE_PX)
      this.renderer.clearDepth()
      this.renderer.render(this.gizmoScene, this.gizmoCamera)
      this.renderer.setScissorTest(false)
      return
    }

    this.roadBlendValue += ((this.roadMotionEnabled ? 1.0 : 0.0) - this.roadBlendValue) * smoothAlpha
    if (this.roadMotionEnabled && !this.targetIsCharging) {
      this.roadScrollDistanceM = (this.roadScrollDistanceM + this.displayedSpeedMps * dt) % 2200.0
    }
    if (this.gridMaterial.uniforms.uRoadScrollX) {
      this.gridMaterial.uniforms.uRoadScrollX.value = this.roadScrollDistanceM
    }
    if (this.gridMaterial.uniforms.uRoadEnabled) {
      this.gridMaterial.uniforms.uRoadEnabled.value = this.roadBlendValue
    }

    const pitchAlpha = 1.0 - Math.exp(-6.5 * dt)
    const slopeRad =
      this.roadMotionEnabled && !this.targetIsCharging
        ? Math.atan(this.targetGradePct / 100.0)
        : 0.0
    const goalPitchRad =
      slopeRad + (this.roadMotionEnabled ? this.targetLongitudinalBiasRad : 0.0)
    this.displayedChassisPitchRad += (goalPitchRad - this.displayedChassisPitchRad) * pitchAlpha
    this.displayedSquatBiasM +=
      ((this.roadMotionEnabled ? this.targetLongitudinalBiasRad : 0.0) * 0.7 -
        this.displayedSquatBiasM) *
      pitchAlpha

    const halfWheelbaseM = Math.max(this.displayedWheelbaseMm / 2000.0, BASE_AXLE_HALF_X * 0.8)
    const pitchLiftY = Math.abs(Math.sin(this.displayedChassisPitchRad)) * halfWheelbaseM
    const speedCompression = this.roadMotionEnabled
      ? Math.min(this.displayedSpeedMps / 28.0, 1.0) * 0.007
      : 0.0
    this.rig.root.rotation.z = this.displayedChassisPitchRad
    this.rig.root.position.y = Math.max(0.0, pitchLiftY - speedCompression)
    if (this.contactShadowMesh && this.contactShadowMaterial) {
      const lenScale = this.displayedLengthMm / (BASE_SHELL_LENGTH_M * 1000.0)
      const widScale = this.displayedWidthMm / (BASE_SHELL_WIDTH_M * 1000.0)
      this.contactShadowMesh.scale.set(lenScale, 1.0, widScale)
      this.contactShadowMaterial.opacity =
        0.85 * Math.max(0.2, 1.0 - 0.6 * this.displayedExplodeFactor)
    }

    if (this.swapHighlightRemainingS > 0.0) {
      this.swapHighlightRemainingS = Math.max(0.0, this.swapHighlightRemainingS - dt)
      if (this.swapHighlightRemainingS === 0.0) {
        this.swapHighlightPartId = null
        this.visualsDirty = true
      }
    }

    if (this.shellInsertRemainingS > 0.0) {
      this.shellInsertRemainingS = Math.max(0.0, this.shellInsertRemainingS - dt)
      this.applyShellOpacity()
    }

    if (this.faultPulseRemainingS > 0.0) {
      this.faultPulseRemainingS = Math.max(0.0, this.faultPulseRemainingS - dt)
      if (this.faultPulseRemainingS === 0.0) {
        this.faultPulsePartId = null
        this.visualsDirty = true
      }
    }

    if (this.pointerDirty && !this.isOrbitDragging) {
      const nowMs = performance.now()
      if (nowMs - this.lastHoverRaycastMs >= HOVER_RAYCAST_INTERVAL_MS) {
        this.pointerDirty = false
        this.updateHoverFromPointer(nowMs)
      }
    }

    const morphed = this.stepProportionsMorph(dt)

    const showcaseTick = this.showcaseReel.isActive() ? this.showcaseReel.advance(dt) : null
    if (showcaseTick) {
      for (const cue of showcaseTick.triggeredCues) {
        for (const cb of this.showcaseCueCallbacks) cb(cue)
      }
      if (showcaseTick.evalRes.active) {
        const scEval = showcaseTick.evalRes
        this.cameraLerpActive = false
        this.autoOrbitEnabled = false
        this.targetExplodeFactor = scEval.explodeFactor
        if (scEval.sectionCut.enabled || this.showcaseHadSectionCut) {
          this.sectionCutState = { ...scEval.sectionCut }
          this.showcaseHadSectionCut = scEval.sectionCut.enabled
        }
      }
    }

    const seqWasActive = this.openingSequence.isActive()
    const seqEval = seqWasActive ? this.openingSequence.advance(dt, this.xRayOpacity) : null

    const prevExplode = this.displayedExplodeFactor
    this.displayedExplodeFactor +=
      (this.targetExplodeFactor - this.displayedExplodeFactor) * (1.0 - Math.exp(-8.5 * dt))

    if (seqEval && seqEval.active) {
      this.applyShellOpacity(seqEval.shellOpacity)
      const seqLerp = 1.0 - Math.exp(-11.0 * dt)
      this.displayedShellFactor +=
        (seqEval.shellLiftFactor * 1.25 - this.displayedShellFactor) * seqLerp
      this.hasResidualSequenceExplode = true

      for (const entry of this.rig.shellMovableEntries) {
        this.tmpLerpVec.lerpVectors(
          entry.assembledPosition,
          entry.explodedPosition,
          this.displayedShellFactor,
        )
        entry.obj.position.copy(this.tmpLerpVec)
      }
      for (let i = 0; i < this.cachedPartIds.length; i++) {
        const pid = this.cachedPartIds[i]
        const goal = seqEval.partExplodeFactors[pid] ?? 0.0
        const prevPartExp = this.displayedPartExplode[pid] ?? 0.0
        const nextPartExp = prevPartExp + (goal - prevPartExp) * seqLerp
        this.displayedPartExplode[pid] = nextPartExp
        for (const entry of this.rig.parts[pid].movableEntries) {
          this.tmpLerpVec.lerpVectors(entry.assembledPosition, entry.explodedPosition, nextPartExp)
          entry.obj.position.copy(this.tmpLerpVec)
        }
      }

      const nextSetIds = seqEval.activeStage?.highlightPartIds ?? []
      let hlChanged = this.sequenceHighlightSet.size !== nextSetIds.length
      if (!hlChanged) {
        for (const pid of nextSetIds) {
          if (!this.sequenceHighlightSet.has(pid)) {
            hlChanged = true
            break
          }
        }
      }
      if (hlChanged) {
        this.sequenceHighlightSet.clear()
        for (const pid of nextSetIds) {
          this.sequenceHighlightSet.add(pid)
        }
        this.visualsDirty = true
      }

      const prevDamp = this.controls.enableDamping
      this.controls.enableDamping = false
      this.activeCamera.position.copy(seqEval.cameraPosition)
      this.controls.target.copy(seqEval.cameraTarget)
      this.controls.update()
      this.controls.enableDamping = prevDamp
      this.emitSequenceState(seqEval)
    } else {
      if (seqWasActive && seqEval) {
        // Opening sequence completed normally at t=10s -> clean handoff at hero ISO angle
        this.sequenceHighlightSet.clear()
        this.applyShellOpacity()
        this.visualsDirty = true
        const prevDamp = this.controls.enableDamping
        this.controls.enableDamping = false
        this.activeCamera.position.copy(CAMERA_PRESETS.iso.position)
        this.controls.target.copy(CAMERA_PRESETS.iso.target)
        this.controls.update()
        this.controls.enableDamping = prevDamp
        this.emitSequenceState(seqEval, true)
      }

      if (showcaseTick?.evalRes.active) {
        this.applyShellOpacity(showcaseTick.evalRes.shellOpacity)
      }

      const insertingPart =
        this.swapHighlightPartId !== null && this.swapHighlightRemainingS > 0.0
      const insertingShell = this.shellInsertRemainingS > 0.0

      if (this.hasResidualSequenceExplode) {
        const settleAlpha = 1.0 - Math.exp(-9.5 * dt)
        let stillSettling = false
        this.displayedShellFactor +=
          (this.displayedExplodeFactor - this.displayedShellFactor) * settleAlpha
        if (Math.abs(this.displayedShellFactor - this.displayedExplodeFactor) > 0.0005) {
          stillSettling = true
        } else {
          this.displayedShellFactor = this.displayedExplodeFactor
        }
        for (const entry of this.rig.shellMovableEntries) {
          this.tmpLerpVec.lerpVectors(
            entry.assembledPosition,
            entry.explodedPosition,
            this.displayedShellFactor,
          )
          entry.obj.position.copy(this.tmpLerpVec)
        }
        for (let i = 0; i < this.cachedPartIds.length; i++) {
          const pid = this.cachedPartIds[i]
          const prevPartExp = this.displayedPartExplode[pid] ?? this.displayedExplodeFactor
          const nextPartExp =
            prevPartExp + (this.displayedExplodeFactor - prevPartExp) * settleAlpha
          if (Math.abs(nextPartExp - this.displayedExplodeFactor) > 0.0005) {
            stillSettling = true
            this.displayedPartExplode[pid] = nextPartExp
          } else {
            this.displayedPartExplode[pid] = this.displayedExplodeFactor
          }
          for (const entry of this.rig.parts[pid].movableEntries) {
            this.tmpLerpVec.lerpVectors(
              entry.assembledPosition,
              entry.explodedPosition,
              this.displayedPartExplode[pid] ?? this.displayedExplodeFactor,
            )
            entry.obj.position.copy(this.tmpLerpVec)
          }
        }
        if (!stillSettling) {
          this.hasResidualSequenceExplode = false
        }
      } else if (
        morphed ||
        insertingPart ||
        insertingShell ||
        this.swapInsertWasActive ||
        this.shellInsertWasActive ||
        Math.abs(this.displayedExplodeFactor - prevExplode) > 0.0002 ||
        Math.abs(this.targetExplodeFactor - this.displayedExplodeFactor) > 0.0005
      ) {
        const f = this.displayedExplodeFactor
        const shellT = insertingShell
          ? Math.min(
              Math.max(1.0 - this.shellInsertRemainingS / SWAP_HIGHLIGHT_DURATION_S, 0.0),
              1.0,
            )
          : 1.0
        const shellInsertFactor = Math.pow(1.0 - shellT, 3.0) * 0.42
        const partT = insertingPart
          ? Math.min(
              Math.max(1.0 - this.swapHighlightRemainingS / SWAP_HIGHLIGHT_DURATION_S, 0.0),
              1.0,
            )
          : 1.0
        const partInsertFactor = Math.pow(1.0 - partT, 3.0) * 0.58

        for (const entry of this.rig.shellMovableEntries) {
          this.tmpLerpVec.lerpVectors(entry.assembledPosition, entry.explodedPosition, f)
          if (insertingShell) {
            this.applyInsertOffset(entry, shellInsertFactor, 0.28)
          }
          entry.obj.position.copy(this.tmpLerpVec)
        }
        for (let i = 0; i < this.cachedPartIds.length; i++) {
          const pid = this.cachedPartIds[i]
          const isSwapInserting = insertingPart && this.swapHighlightPartId === pid
          for (const entry of this.rig.parts[pid].movableEntries) {
            this.tmpLerpVec.lerpVectors(entry.assembledPosition, entry.explodedPosition, f)
            if (isSwapInserting) {
              this.applyInsertOffset(entry, partInsertFactor, 0.22)
            }
            entry.obj.position.copy(this.tmpLerpVec)
          }
        }
        if (!insertingPart) this.swapInsertWasActive = false
        if (!insertingShell) this.shellInsertWasActive = false
      }
    }

    const showCogNow = this.cogVisible && this.benchPartId === null && !(seqEval && seqEval.active)
    this.cogMarkerGroup.visible = showCogNow
    if (this.cogPlumbLine) this.cogPlumbLine.visible = showCogNow
    if (this.cogGroundRing) this.cogGroundRing.visible = showCogNow
    if (showCogNow) {
      const cogAlpha = 1.0 - Math.exp(-10.0 * dt)
      this.cogCurrentPos.lerp(this.cogTargetPos, cogAlpha)
      this.cogMarkerGroup.position.copy(this.cogCurrentPos)
      this.cogMarkerGroup.rotation.y += 0.85 * dt
      if (this.cogGroundRing) {
        this.cogGroundRing.position.set(this.cogCurrentPos.x, 0.006, this.cogCurrentPos.z)
      }
      if (this.cogPlumbLine) {
        const posAttr = this.cogPlumbLine.geometry.getAttribute(
          'position',
        ) as THREE.BufferAttribute
        posAttr.setXYZ(0, this.cogCurrentPos.x, 0.006, this.cogCurrentPos.z)
        posAttr.setXYZ(1, this.cogCurrentPos.x, this.cogCurrentPos.y, this.cogCurrentPos.z)
        posAttr.needsUpdate = true
      }
    }

    for (let i = 0; i < NUM_BATTERY_MODULES; i++) {
      const mat = this.rig.moduleMaterials[i]
      if (mat) {
        if (mat.uniforms.uTemp) mat.uniforms.uTemp.value = this.displayedTempsC[i]
        if (mat.uniforms.uTime) mat.uniforms.uTime.value = this.simClockS
        if (mat.uniforms.uFaultIntensity) {
          mat.uniforms.uFaultIntensity.value = this.displayedFaultIntensity
        }
        if (mat.uniforms.uThermalOverlay) {
          mat.uniforms.uThermalOverlay.value = this.thermalOverlayEnabled ? 1.0 : 0.0
        }
      }
    }

    const speedFactor = Math.min(this.displayedSpeedMps / 15.0, 1.3)
    const suspAmp = this.targetRoadRoughness * speedFactor * 0.022
    const strutHooks = this.rig.specHooks.strutDynamicGroups
    for (let i = 0; i < strutHooks.length; i++) {
      const phase = this.simClockS * (12.0 + 8.0 * speedFactor) + i * 1.4
      const axleSign = strutHooks[i].group.rotation.z >= 0 ? 1.0 : -1.0
      strutHooks[i].group.position.y =
        strutHooks[i].baseY + Math.sin(phase) * suspAmp + axleSign * this.displayedSquatBiasM
    }

    if (this.visualsDirty) {
      this.refreshPartVisuals()
    } else {
      this.refreshAnimatedPartVisuals()
    }

    this.updateSectionClipPlaneAndReticle()

    const wheelOmega = this.displayedSpeedMps / WHEEL_RADIUS_M
    const rawMotorOmega = (this.displayedMotorRpm * Math.PI * 2.0) / 60.0
    for (const wheel of this.rig.wheelSpinGroups) {
      wheel.rotation.z -= wheelOmega * dt
    }

    const eduSpins = this.rig.specHooks.eduSpinBindings
    for (let i = 0; i < eduSpins.length; i++) {
      const spinItem = eduSpins[i]
      const omega =
        spinItem.spinSource === 'motor' && rawMotorOmega > 0.05
          ? rawMotorOmega
          : wheelOmega * spinItem.ratio
      const dir = spinItem.spinDir ?? 1
      spinItem.obj.rotation.z -= omega * dir * dt
    }

    const fanOmega = 2.0 + 18.0 * dutyNorm
    for (const rotor of this.rig.specHooks.radiatorFanRotors) {
      rotor.rotation.x += fanOmega * dt
    }

    for (const flowMat of this.rig.energyFlowMaterials) {
      if (flowMat.uniforms.uPhase) flowMat.uniforms.uPhase.value = this.flowPhase
      if (flowMat.uniforms.uIntensity) flowMat.uniforms.uIntensity.value = normalizedFlow
      if (flowMat.uniforms.uIsRegen) flowMat.uniforms.uIsRegen.value = this.targetIsRegen ? 1.0 : 0.0
    }

    for (const coolMat of this.rig.specHooks.coolantFlowMaterials) {
      if (coolMat.uniforms.uPhase) coolMat.uniforms.uPhase.value = this.coolantPhase
      if (coolMat.uniforms.uIntensity) coolMat.uniforms.uIntensity.value = dutyNorm
    }

    const showStation = this.targetIsCharging
    this.rig.specHooks.chargeStationGroup.visible = showStation
    this.rig.specHooks.ccs2InternalFlowMesh.visible = showStation
    const chargeLedHex = this.targetChargingThrottled ? 0xf59e0b : 0x10b981
    this.rig.specHooks.stationStatusLedMat.color.setHex(chargeLedHex)
    this.rig.specHooks.stationStatusLedMat.emissive.setHex(chargeLedHex)
    const chargeNorm = showStation
      ? Math.min(Math.max(this.displayedChargingPowerKw / 60.0, 0.16), 1.0)
      : 0.0
    this.chargingFlowPhase = (this.chargingFlowPhase + (0.85 + 2.9 * chargeNorm) * dt) % 100.0
    for (const cMat of this.rig.specHooks.chargingFlowMaterials) {
      if (cMat.uniforms.uPhase) cMat.uniforms.uPhase.value = this.chargingFlowPhase
      if (cMat.uniforms.uIntensity) cMat.uniforms.uIntensity.value = chargeNorm
    }

    this.updateEnvironmentEffects(dt)

    if (showcaseTick?.evalRes.active) {
      const scEval = showcaseTick.evalRes
      const aspect = this.width / Math.max(1, this.height)
      const portraitScale =
        aspect < 1.15 ? Math.min(1.15 / Math.max(aspect, 0.52), 1.48) : 1.0
      const rad = scEval.vehicleRadius * portraitScale
      const prevDamp = this.controls.enableDamping
      this.controls.enableDamping = false
      this.activeCamera.position.set(
        Math.cos(scEval.vehicleAzimuthRad) * rad,
        scEval.vehicleHeightY * (aspect < 1.0 ? 1.1 : 1.0),
        Math.sin(scEval.vehicleAzimuthRad) * rad,
      )
      this.controls.target.copy(scEval.vehicleTarget)
      this.controls.update()
      this.controls.enableDamping = prevDamp
      this.emitShowcaseState(scEval)
    } else if (!seqEval?.active) {
      if (this.cameraLerpActive) {
        const camAlpha = 1.0 - Math.exp(-8.5 * dt)
        this.activeCamera.position.lerp(this.cameraTargetPos, camAlpha)
        this.controls.target.lerp(this.controlsTargetGoal, camAlpha)
        if (this.projectionMode === 'orthographic') {
          this.orthoBaseHalfHeight +=
            (this.orthoTargetHalfHeight - this.orthoBaseHalfHeight) * camAlpha
          this.orthographicCamera.zoom += (1.0 - this.orthographicCamera.zoom) * camAlpha
          this.updateCameraProjections()
        }
        if (
          this.activeCamera.position.distanceTo(this.cameraTargetPos) < 0.015 &&
          this.controls.target.distanceTo(this.controlsTargetGoal) < 0.01 &&
          (this.projectionMode !== 'orthographic' ||
            (Math.abs(this.orthoBaseHalfHeight - this.orthoTargetHalfHeight) < 0.01 &&
              Math.abs(this.orthographicCamera.zoom - 1.0) < 0.01))
        ) {
          this.activeCamera.position.copy(this.cameraTargetPos)
          this.controls.target.copy(this.controlsTargetGoal)
          if (this.projectionMode === 'orthographic') {
            this.orthoBaseHalfHeight = this.orthoTargetHalfHeight
            this.orthographicCamera.zoom = 1.0
            this.updateCameraProjections()
          }
          this.cameraLerpActive = false
        }
      }

      this.controls.autoRotateSpeed = 0.9
      this.controls.autoRotate = this.autoOrbitEnabled && !this.cameraLerpActive
      this.controls.update()
      this.emitCalloutPosition()
    } else if (this.lastCalloutEmitKey !== 'null') {
      this.lastCalloutEmitKey = 'null'
      for (const cb of this.calloutCallbacks) cb(null)
    }

    this.renderer.setScissorTest(false)
    this.renderer.setViewport(0, 0, this.width, this.height)
    this.renderer.clear()
    this.renderer.render(this.scene, this.activeCamera)

    const gizmoX = Math.max(0, this.width - GIZMO_SIZE_PX - GIZMO_MARGIN_PX)
    const gizmoY = GIZMO_MARGIN_PX
    this.gizmoCamera.position
      .copy(this.activeCamera.position)
      .sub(this.controls.target)
      .normalize()
      .multiplyScalar(3.4)
    this.gizmoCamera.lookAt(0, 0, 0)

    this.renderer.setScissorTest(true)
    this.renderer.setViewport(gizmoX, gizmoY, GIZMO_SIZE_PX, GIZMO_SIZE_PX)
    this.renderer.setScissor(gizmoX, gizmoY, GIZMO_SIZE_PX, GIZMO_SIZE_PX)
    this.renderer.clearDepth()
    this.renderer.render(this.gizmoScene, this.gizmoCamera)
    this.renderer.setScissorTest(false)
  }

  dispose(): void {
    this.autoOrbitEnabled = false
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    if (this.resizeObserver !== null) {
      this.resizeObserver.disconnect()
      this.resizeObserver = null
    }

    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound)

    const dom = this.renderer?.domElement
    if (dom) {
      dom.removeEventListener('pointerdown', this.onPointerDownBound)
      dom.removeEventListener('pointerup', this.onPointerUpBound)
      dom.removeEventListener('pointermove', this.onPointerMoveBound)
      dom.removeEventListener('pointerenter', this.onPointerEnterBound)
      dom.removeEventListener('pointerleave', this.onPointerLeaveBound)
      dom.removeEventListener('dblclick', this.onDblClickBound)
      dom.removeEventListener('contextmenu', this.onContextMenuBound)
      dom.removeEventListener('webglcontextlost', this.onContextLostBound)
      dom.removeEventListener('webglcontextrestored', this.onContextRestoredBound)
      dom.remove()
    }

    this.showcaseReel.stop()
    this.bench.dispose()
    this.controls?.dispose()
    this.controls = null

    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()

    const collectResources = (rootObj: THREE.Object3D) => {
      rootObj.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose()
        }
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments || obj instanceof THREE.Line) {
          geometries.add(obj.geometry)
          if (Array.isArray(obj.material)) {
            for (const mat of obj.material) {
              materials.add(mat)
            }
          } else {
            materials.add(obj.material)
          }
        }
      })
    }

    collectResources(this.scene)
    collectResources(this.gizmoScene)

    for (const geom of geometries) {
      geom.dispose()
    }
    for (const mat of materials) {
      mat.dispose()
    }

    this.studioEnvTarget?.dispose()
    this.studioEnvTarget = null
    this.scene.environment = null
    this.contactShadowTexture?.dispose()
    this.contactShadowTexture = null

    this.renderer?.dispose()
    this.renderer = null
    this.container = null
    this.moduleSelectCallbacks.clear()
    this.partSelectCallbacks.clear()
    this.partHoverCallbacks.clear()
    this.designPartSelectCallbacks.clear()
    this.designPartHoverCallbacks.clear()
    this.calloutCallbacks.clear()
    this.bodyArchetypeCallbacks.clear()
    this.sequenceCallbacks.clear()
    this.sequenceCalloutMoveCallbacks.clear()
    this.benchChangeCallbacks.clear()
    this.benchOpenRequestCallbacks.clear()
    this.benchSubPartChangeCallbacks.clear()
    this.sectionStateChangeCallbacks.clear()
    this.contextMenuCallbacks.clear()
    this.sectionCoordCallbacks.clear()
    this.showcaseStateCallbacks.clear()
    this.showcaseCueCallbacks.clear()
    if (activeViewportEngineInstance === this) {
      activeViewportEngineInstance = null
    }
  }
}
