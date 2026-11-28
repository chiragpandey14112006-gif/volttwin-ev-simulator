import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { PartId, PartStatus, RoadSurfaceId, TelemetryFrame } from '../types/telemetry'
import { createCadGridMaterial } from './thermalShader'
import {
  buildVehicleDigitalTwin,
  NUM_BATTERY_MODULES,
  type VehicleRig,
  WHEEL_RADIUS_M,
} from './vehicleBuilder'

export type CameraPreset = 'iso' | 'top' | 'battery' | 'drivetrain'
export type ViewportDisplayMode = 'thermal' | 'health'
export type ModuleSelectCallback = (moduleId: number | null) => void
export type PartSelectCallback = (partId: PartId | null) => void
export type PartHoverCallback = (partId: PartId | null) => void
export type CalloutCoordsCallback = (
  coords: { x: number; y: number; partId: PartId; partName: string } | null,
) => void

interface CameraRigPose {
  position: THREE.Vector3
  target: THREE.Vector3
}

const CAMERA_PRESETS: Record<CameraPreset, CameraRigPose> = {
  iso: {
    position: new THREE.Vector3(4.35, 2.25, 4.05),
    target: new THREE.Vector3(0.0, 0.45, 0.0),
  },
  top: {
    position: new THREE.Vector3(0.01, 5.75, 0.01),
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
  dry_asphalt: { color: 0x38bdf8, mix: 0.08 },
  wet_monsoon: { color: 0x0ea5e9, mix: 0.42 },
  gravel_rough: { color: 0xd97706, mix: 0.28 },
  snow_ice: { color: 0xe0f2fe, mix: 0.52 },
}

const RAIN_STREAK_COUNT = 110
const WIND_STREAM_COUNT = 42
const GIZMO_SIZE_PX = 84
const GIZMO_MARGIN_PX = 14

export class ViewportEngine {
  private container: HTMLElement | null = null
  private renderer: THREE.WebGLRenderer | null = null
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls | null = null
  private rig: VehicleRig
  private gridMaterial: THREE.ShaderMaterial

  private rainLines!: THREE.LineSegments
  private rainPositions!: Float32Array
  private windLines!: THREE.LineSegments
  private windPositions!: Float32Array

  private gizmoScene: THREE.Scene
  private gizmoCamera: THREE.PerspectiveCamera

  private raycaster = new THREE.Raycaster()
  private pointerNdc = new THREE.Vector2()
  private pointerDownPos = new THREE.Vector2()

  private resizeObserver: ResizeObserver | null = null
  private rafId: number | null = null
  private lastFrameMs = 0
  private simClockS = 0
  private flowPhase = 0
  private coolantPhase = 0

  private width = 1
  private height = 1

  private targetTempsC = new Float32Array(NUM_BATTERY_MODULES).fill(25.0)
  private displayedTempsC = new Float32Array(NUM_BATTERY_MODULES).fill(25.0)
  private targetFaultIntensity = 0.0
  private displayedFaultIntensity = 0.0
  private targetSpeedMps = 0.0
  private displayedSpeedMps = 0.0
  private targetFlowPowerKw = 0.0
  private displayedFlowPowerKw = 0.0
  private targetIsRegen = false
  private targetPumpDutyPct = 25.0
  private targetBrakeTempC = 25.0
  private targetRoadRoughness = 0.12
  private targetPrecipitationMmh = 0.0
  private targetWindSpeedKmh = 0.0
  private targetWindHeadingDeg = 0.0

  private partStatuses: Partial<Record<PartId, PartStatus>> = {}
  private partStress: Partial<Record<PartId, number>> = {}
  private partSpecs: Partial<Record<PartId, string>> = {}
  private displayMode: ViewportDisplayMode = 'thermal'

  private targetExplodeFactor = 0.0
  private displayedExplodeFactor = 0.0
  private tmpLerpVec = new THREE.Vector3()
  private tmpProjectVec = new THREE.Vector3()

  private selectedModuleId: number | null = null
  private selectedPartId: PartId | null = 'battery_pack'
  private hoveredPartId: PartId | null = null
  private isolatedPartId: PartId | null = null
  private xRayOpacity = 0.18

  private moduleSelectCallbacks = new Set<ModuleSelectCallback>()
  private partSelectCallbacks = new Set<PartSelectCallback>()
  private partHoverCallbacks = new Set<PartHoverCallback>()
  private calloutCallbacks = new Set<CalloutCoordsCallback>()

  private cameraLerpActive = false
  private cameraTargetPos = CAMERA_PRESETS.iso.position.clone()
  private controlsTargetGoal = CAMERA_PRESETS.iso.target.clone()

  private readonly onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e)
  private readonly onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e)
  private readonly onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e)

  constructor() {
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x0b0e11)

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 80)
    this.camera.position.copy(CAMERA_PRESETS.iso.position)

    this.gizmoScene = new THREE.Scene()
    this.gizmoCamera = new THREE.PerspectiveCamera(35, 1, 0.1, 20)

    this.setupLighting()
    this.gridMaterial = createCadGridMaterial()
    this.setupFloorGrid()
    this.setupOrientationGizmo()
    this.setupEnvironmentCues()

    this.rig = buildVehicleDigitalTwin()
    this.scene.add(this.rig.root)
    this.refreshPartVisuals()
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x0b0e11, 0.72)
    this.scene.add(hemi)

    const keyLight = new THREE.DirectionalLight(0xe6edf3, 1.85)
    keyLight.position.set(5.5, 8.0, 4.5)
    this.scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65)
    rimLight.position.set(-6.0, 3.8, -5.0)
    this.scene.add(rimLight)

    const underFill = new THREE.DirectionalLight(0x334155, 0.5)
    underFill.position.set(0.0, -3.0, 1.5)
    this.scene.add(underFill)
  }

  private setupFloorGrid(): void {
    const gridGeom = new THREE.PlaneGeometry(22, 22)
    gridGeom.rotateX(-Math.PI / 2)
    const gridMesh = new THREE.Mesh(gridGeom, this.gridMaterial)
    gridMesh.position.y = 0.0
    this.scene.add(gridMesh)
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
    // Subtle deterministic rain streak geometry (hidden unless precipitation > 2 mm/h)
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

    // Subtle deterministic wind streamline streaks (hidden unless |wind| >= 12 km/h)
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
    renderer.toneMappingExposure = 1.08
    renderer.setClearColor(0x0b0e11, 1)
    renderer.autoClear = false

    const rect = container.getBoundingClientRect()
    this.width = Math.max(1, Math.floor(rect.width))
    this.height = Math.max(1, Math.floor(rect.height))
    renderer.setSize(this.width, this.height)
    this.camera.aspect = this.width / this.height
    this.camera.updateProjectionMatrix()

    container.appendChild(renderer.domElement)
    this.renderer = renderer

    const controls = new OrbitControls(this.camera, renderer.domElement)
    controls.target.copy(CAMERA_PRESETS.iso.target)
    controls.enableDamping = true
    controls.dampingFactor = 0.075
    controls.minDistance = 1.6
    controls.maxDistance = 14.0
    controls.maxPolarAngle = Math.PI * 0.49
    controls.addEventListener('start', () => {
      this.cameraLerpActive = false
    })
    controls.update()
    this.controls = controls

    renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound)
    renderer.domElement.addEventListener('pointerup', this.onPointerUpBound)
    renderer.domElement.addEventListener('pointermove', this.onPointerMoveBound)

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const nextW = Math.max(1, Math.floor(entry.contentRect.width))
      const nextH = Math.max(1, Math.floor(entry.contentRect.height))
      if (nextW === this.width && nextH === this.height) return
      this.width = nextW
      this.height = nextH
      this.camera.aspect = nextW / nextH
      this.camera.updateProjectionMatrix()
      this.renderer?.setSize(nextW, nextH)
    })
    this.resizeObserver.observe(container)

    this.lastFrameMs = performance.now()
    const tick = (nowMs: number) => {
      this.rafId = requestAnimationFrame(tick)
      const dt = Math.min(Math.max((nowMs - this.lastFrameMs) / 1000, 0.001), 0.1)
      this.lastFrameMs = nowMs
      this.renderFrame(dt)
    }
    this.rafId = requestAnimationFrame(tick)
  }

  updateTelemetry(frame: TelemetryFrame): void {
    const count = Math.min(frame.modules.length, NUM_BATTERY_MODULES)
    for (let i = 0; i < count; i++) {
      const mod = frame.modules[i]
      if (mod !== undefined && mod.id >= 0 && mod.id < NUM_BATTERY_MODULES) {
        this.targetTempsC[mod.id] = mod.temp_c
      }
    }

    for (const part of frame.parts) {
      this.partStatuses[part.part_id] = part.status
      this.partStress[part.part_id] = part.stress_pct / 100.0
      this.partSpecs[part.part_id] = part.active_spec

      if (part.part_id === 'cooling_loop') {
        const duty = part.metrics.pump_duty_pct
        this.targetPumpDutyPct = typeof duty === 'number' ? duty : 25.0
      } else if (part.part_id === 'brake_system') {
        this.targetBrakeTempC = part.temp_c
      } else if (part.part_id === 'suspension_struts') {
        const rough = part.metrics.road_roughness
        this.targetRoadRoughness = typeof rough === 'number' ? rough : 0.12
      }
    }

    this.syncSpecVisuals()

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

    if (frame.regen_power_kw > 0.15) {
      this.targetIsRegen = true
      this.targetFlowPowerKw = frame.regen_power_kw
    } else {
      this.targetIsRegen = false
      this.targetFlowPowerKw = Math.abs(frame.motor_power_kw)
    }
  }

  private syncSpecVisuals(): void {
    const hooks = this.rig.specHooks

    const brakeSpec = this.partSpecs.brake_system ?? 'cast_iron'
    if (brakeSpec === 'carbon_ceramic') {
      hooks.brakeRotorMat.color.setHex(0x1f242d)
      hooks.brakeRotorMat.metalness = 0.35
      hooks.brakeRotorMat.roughness = 0.72
      hooks.brakeCaliperMat.color.setHex(0xb45309)
    } else {
      hooks.brakeRotorMat.color.setHex(0x475569)
      hooks.brakeRotorMat.metalness = 0.88
      hooks.brakeRotorMat.roughness = 0.28
      hooks.brakeCaliperMat.color.setHex(0x334155)
    }

    const coolSpec = this.partSpecs.cooling_loop ?? 'dual_loop_liquid'
    const showLiquid = coolSpec !== 'air_cooled'
    for (const obj of hooks.coolingLiquidObjects) {
      obj.visible = showLiquid
    }
    hooks.coolingBodyMat.color.setHex(showLiquid ? 0x1f3644 : 0x475569)

    const invSpec = this.partSpecs.traction_inverter ?? 'igbt_standard'
    hooks.inverterBodyMat.color.setHex(invSpec === 'sic_performance' ? 0x475569 : 0x2d3748)

    const packSpec = this.partSpecs.battery_pack ?? 'lfp_prism'
    hooks.batteryRailMat.color.setHex(packSpec === 'nmc_high_density' ? 0x312e81 : 0x262e3a)

    const suspSpec = this.partSpecs.suspension_struts ?? 'twin_tube_std'
    hooks.strutSpringMat.color.setHex(suspSpec === 'adaptive_monotube' ? 0x38bdf8 : 0x64748b)

    const tireSpec = this.partSpecs.tyres_hubs ?? 'eco_low_crr'
    hooks.alloyMat.color.setHex(tireSpec === 'all_terrain_grip' ? 0x948364 : 0x64748b)
  }

  setCameraView(preset: CameraPreset): void {
    const pose = CAMERA_PRESETS[preset]
    this.cameraTargetPos.copy(pose.position)
    this.controlsTargetGoal.copy(pose.target)
    this.cameraLerpActive = true
  }

  setXRayOpacity(val: number): void {
    const clamped = Math.min(Math.max(val, 0.0), 0.7)
    this.xRayOpacity = clamped
    this.applyShellOpacity()
  }

  private applyShellOpacity(): void {
    const factor = this.isolatedPartId !== null ? 0.14 : 1.0
    const lowerMat = this.rig.shellMaterials[0]
    const upperMat = this.rig.shellMaterials[1]
    if (lowerMat) {
      const val = this.xRayOpacity * factor
      lowerMat.opacity = val
      lowerMat.visible = val > 0.005
    }
    if (upperMat) {
      const val = Math.min(0.75, this.xRayOpacity * 1.32) * factor
      upperMat.opacity = val
      upperMat.visible = val > 0.005
    }
    for (const edge of this.rig.shellEdges) {
      if (edge.material instanceof THREE.LineBasicMaterial) {
        edge.material.opacity = this.isolatedPartId !== null ? 0.15 : 0.45
      }
    }
  }

  setExplodedFactor(factor: number): void {
    this.targetExplodeFactor = Math.min(Math.max(factor, 0.0), 1.0)
  }

  setExplodedView(enabled: boolean): void {
    this.setExplodedFactor(enabled ? 1.0 : 0.0)
  }

  setDisplayMode(mode: ViewportDisplayMode): void {
    this.displayMode = mode
    for (const mat of this.rig.moduleMaterials) {
      if (mat.uniforms.uHealthMode) {
        mat.uniforms.uHealthMode.value = mode === 'health' ? 1.0 : 0.0
      }
    }
    this.refreshPartVisuals()
  }

  isolateSelectedPart(enabled: boolean): void {
    const target = enabled ? (this.selectedPartId ?? 'battery_pack') : null
    this.setIsolatedPart(target)
  }

  setIsolatedPart(partId: PartId | null): void {
    this.isolatedPartId = partId
    this.applyShellOpacity()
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

  onCalloutUpdate(cb: CalloutCoordsCallback): () => void {
    this.calloutCallbacks.add(cb)
    return () => {
      this.calloutCallbacks.delete(cb)
    }
  }

  getSelectedModuleId(): number | null {
    return this.selectedModuleId
  }

  getSelectedPartId(): PartId | null {
    return this.selectedPartId
  }

  selectModule(moduleId: number | null): void {
    this.setSelectedModule(moduleId, false)
  }

  selectPart(partId: PartId | null): void {
    this.setSelectedPart(partId, false)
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

  private setSelectedPart(partId: PartId | null, notify = true): void {
    this.selectedPartId = partId
    if (partId !== null) {
      const binding = this.rig.parts[partId]
      const firstEntry = binding.movableEntries[0]
      const focusPoint = firstEntry ? firstEntry.obj.position.clone() : binding.anchorLocal.clone()
      if (focusPoint.lengthSq() < 0.001) {
        focusPoint.copy(binding.anchorLocal)
      }
      this.controlsTargetGoal.copy(focusPoint)
      if (this.controls) {
        const offset = this.camera.position.clone().sub(this.controls.target)
        this.cameraTargetPos.copy(focusPoint).add(offset)
        this.cameraLerpActive = true
      }
    }
    this.refreshPartVisuals()
    if (notify) {
      for (const cb of this.partSelectCallbacks) {
        cb(partId)
      }
    }
  }

  private refreshPartVisuals(): void {
    const isolating = this.isolatedPartId !== null
    const inHealthMode = this.displayMode === 'health'
    const packStatus = this.partStatuses.battery_pack ?? 'NOMINAL'

    for (const mat of this.rig.moduleMaterials) {
      if (mat.uniforms.uHealthColor) {
        (mat.uniforms.uHealthColor.value as THREE.Color).setHex(HEALTH_COLORS_HEX[packStatus])
      }
      if (mat.uniforms.uDimmed) {
        mat.uniforms.uDimmed.value = isolating && this.isolatedPartId !== 'battery_pack' ? 1.0 : 0.0
      }
    }

    const pulseWave = 0.5 + 0.5 * Math.sin(this.simClockS * 6.0)
    const brakeGlowFactor = Math.min(Math.max((this.targetBrakeTempC - 65.0) / 140.0, 0.0), 1.0)

    for (const partId of Object.keys(this.rig.parts) as PartId[]) {
      const binding = this.rig.parts[partId]
      const isSelected = this.selectedPartId === partId
      const isHovered = this.hoveredPartId === partId
      const isIsolatedTarget = !isolating || this.isolatedPartId === partId
      const status = this.partStatuses[partId] ?? 'NOMINAL'
      const stress = this.partStress[partId] ?? 0.0

      for (const mesh of binding.pickMeshes) {
        mesh.visible = isIsolatedTarget
      }

      const edgeHex = isSelected || isHovered ? 0x38bdf8 : HEALTH_COLORS_HEX[status]
      const edgeOpacity = !isIsolatedTarget
        ? 0.15
        : isSelected || isHovered
          ? 0.96
          : status === 'NOMINAL'
            ? 0.52
            : 0.88
      for (const edge of binding.edges) {
        if (edge.material instanceof THREE.LineBasicMaterial) {
          edge.material.color.setHex(!isIsolatedTarget ? 0x475569 : edgeHex)
          edge.material.opacity = edgeOpacity
        }
      }

      if (partId === 'bms_controller') {
        this.rig.specHooks.bmsLedMat.color.setHex(HEALTH_COLORS_HEX[status])
        this.rig.specHooks.bmsLedMat.emissive.setHex(HEALTH_COLORS_HEX[status])
        this.rig.specHooks.bmsLedMat.emissiveIntensity = status === 'CRITICAL' ? 0.5 + 0.5 * pulseWave : 0.75
      }

      const emissiveHex =
        isSelected || isHovered
          ? 0x38bdf8
          : partId === 'brake_system' && !inHealthMode && brakeGlowFactor > 0.05
            ? brakeGlowFactor > 0.55
              ? 0xef4444
              : 0xf59e0b
            : HEALTH_COLORS_HEX[status]

      const emissiveStrength = !isIsolatedTarget
        ? 0.0
        : inHealthMode
          ? status === 'CRITICAL'
            ? 0.35 + 0.35 * pulseWave
            : status === 'DEGRADED'
              ? 0.28
              : status === 'ELEVATED'
                ? 0.18
                : isSelected || isHovered
                  ? 0.24
                  : 0.08
          : partId === 'brake_system' && brakeGlowFactor > 0.05
            ? 0.18 + 0.62 * brakeGlowFactor
            : status === 'CRITICAL'
              ? 0.24 + 0.20 * pulseWave
              : isSelected || isHovered
                ? 0.22
                : stress * 0.10

      for (const mat of binding.solidMaterials) {
        if (inHealthMode && isIsolatedTarget && partId !== 'hv_busbar_harness') {
          mat.color.setHex(HEALTH_SOLID_HEX[status])
        } else if (!inHealthMode) {
          const baseHex = mat.userData.baseColorHex
          if (typeof baseHex === 'number' && partId !== 'brake_system' && partId !== 'cooling_loop' && partId !== 'traction_inverter' && partId !== 'battery_pack' && partId !== 'suspension_struts' && partId !== 'tyres_hubs') {
            mat.color.setHex(baseHex)
          }
        }
        mat.emissive.setHex(emissiveHex)
        mat.emissiveIntensity = emissiveStrength
      }
    }
  }

  private updatePointerNdc(e: PointerEvent): void {
    const dom = this.renderer?.domElement
    if (!dom) return
    const rect = dom.getBoundingClientRect()
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
  }

  private pickTarget(e: PointerEvent): { moduleId: number | null; partId: PartId | null } {
    this.updatePointerNdc(e)
    this.raycaster.setFromCamera(this.pointerNdc, this.camera)
    const hits = this.raycaster.intersectObjects(this.rig.pickableMeshes, false)
    const first = hits[0]
    if (!first) return { moduleId: null, partId: null }
    const rawMod = first.object.userData.moduleId
    const rawPart = first.object.userData.partId
    return {
      moduleId: typeof rawMod === 'number' ? rawMod : null,
      partId: typeof rawPart === 'string' ? (rawPart as PartId) : null,
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    this.pointerDownPos.set(e.clientX, e.clientY)
  }

  private handlePointerUp(e: PointerEvent): void {
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y)
    if (dist > 5) return
    const { moduleId, partId } = this.pickTarget(e)
    this.setSelectedModule(moduleId, true)
    if (partId !== null) {
      this.setSelectedPart(partId, true)
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    const dom = this.renderer?.domElement
    if (!dom) return
    const { partId } = this.pickTarget(e)
    dom.style.cursor = partId !== null ? 'pointer' : 'grab'
    if (partId !== this.hoveredPartId) {
      this.hoveredPartId = partId
      this.refreshPartVisuals()
      for (const cb of this.partHoverCallbacks) {
        cb(partId)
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
    const targetPartId = this.hoveredPartId ?? this.selectedPartId
    if (targetPartId === null) {
      for (const cb of this.calloutCallbacks) cb(null)
      return
    }
    const binding = this.rig.parts[targetPartId]
    const entry = binding.movableEntries[0]
    if (entry) {
      this.tmpProjectVec
        .copy(binding.anchorLocal)
        .add(entry.obj.position)
        .sub(entry.assembledPosition)
    } else {
      this.tmpProjectVec.copy(binding.anchorLocal)
    }
    this.tmpProjectVec.project(this.camera)
    if (this.tmpProjectVec.z > 1.0) {
      for (const cb of this.calloutCallbacks) cb(null)
      return
    }
    const x = (this.tmpProjectVec.x * 0.5 + 0.5) * this.width
    const y = (-this.tmpProjectVec.y * 0.5 + 0.5) * this.height
    for (const cb of this.calloutCallbacks) {
      cb({ x, y, partId: targetPartId, partName: binding.name })
    }
  }

  private renderFrame(dt: number): void {
    if (!this.renderer || !this.controls) return

    this.simClockS += dt
    const smoothAlpha = 1.0 - Math.exp(-12.0 * dt)

    this.displayedFaultIntensity +=
      (this.targetFaultIntensity - this.displayedFaultIntensity) * smoothAlpha
    this.displayedSpeedMps += (this.targetSpeedMps - this.displayedSpeedMps) * smoothAlpha
    this.displayedFlowPowerKw += (this.targetFlowPowerKw - this.displayedFlowPowerKw) * smoothAlpha

    const prevExplode = this.displayedExplodeFactor
    this.displayedExplodeFactor +=
      (this.targetExplodeFactor - this.displayedExplodeFactor) * (1.0 - Math.exp(-8.5 * dt))
    if (
      Math.abs(this.displayedExplodeFactor - prevExplode) > 0.0002 ||
      Math.abs(this.targetExplodeFactor - this.displayedExplodeFactor) > 0.0005
    ) {
      const f = this.displayedExplodeFactor
      for (const entry of this.rig.shellMovableEntries) {
        this.tmpLerpVec.lerpVectors(entry.assembledPosition, entry.explodedPosition, f)
        entry.obj.position.copy(this.tmpLerpVec)
      }
      for (const partId of Object.keys(this.rig.parts) as PartId[]) {
        for (const entry of this.rig.parts[partId].movableEntries) {
          this.tmpLerpVec.lerpVectors(entry.assembledPosition, entry.explodedPosition, f)
          entry.obj.position.copy(this.tmpLerpVec)
        }
      }
    }

    for (let i = 0; i < NUM_BATTERY_MODULES; i++) {
      this.displayedTempsC[i] += (this.targetTempsC[i] - this.displayedTempsC[i]) * smoothAlpha
      const mat = this.rig.moduleMaterials[i]
      if (mat) {
        if (mat.uniforms.uTemp) mat.uniforms.uTemp.value = this.displayedTempsC[i]
        if (mat.uniforms.uTime) mat.uniforms.uTime.value = this.simClockS
        if (mat.uniforms.uFaultIntensity) {
          mat.uniforms.uFaultIntensity.value = this.displayedFaultIntensity
        }
      }
    }

    // Oscillate suspension struts physically according to road roughness & speed
    const speedFactor = Math.min(this.displayedSpeedMps / 15.0, 1.3)
    const suspAmp = this.targetRoadRoughness * speedFactor * 0.022
    const strutHooks = this.rig.specHooks.strutDynamicGroups
    for (let i = 0; i < strutHooks.length; i++) {
      const phase = this.simClockS * (12.0 + 8.0 * speedFactor) + i * 1.4
      strutHooks[i].group.position.y = strutHooks[i].baseY + Math.sin(phase) * suspAmp
    }

    this.refreshPartVisuals()

    const wheelOmega = this.displayedSpeedMps / WHEEL_RADIUS_M
    for (const wheel of this.rig.wheelSpinGroups) {
      wheel.rotation.z -= wheelOmega * dt
    }

    // Energy flow along HV busbars
    const normalizedFlow = Math.min(this.displayedFlowPowerKw / 75.0, 1.0)
    const dirSign = this.targetIsRegen ? -1.0 : 1.0
    const flowRate = 0.65 + 2.4 * normalizedFlow
    this.flowPhase = (this.flowPhase + dirSign * flowRate * dt) % 100.0
    for (const flowMat of this.rig.energyFlowMaterials) {
      if (flowMat.uniforms.uPhase) flowMat.uniforms.uPhase.value = this.flowPhase
      if (flowMat.uniforms.uIntensity) flowMat.uniforms.uIntensity.value = normalizedFlow
      if (flowMat.uniforms.uIsRegen) flowMat.uniforms.uIsRegen.value = this.targetIsRegen ? 1.0 : 0.0
    }

    // Coolant flow pulsing speed proportional to live pump duty cycle
    const dutyNorm = Math.min(Math.max(this.targetPumpDutyPct / 100.0, 0.0), 1.0)
    this.coolantPhase = (this.coolantPhase + (0.4 + 2.8 * dutyNorm) * dt) % 100.0
    for (const coolMat of this.rig.specHooks.coolantFlowMaterials) {
      if (coolMat.uniforms.uPhase) coolMat.uniforms.uPhase.value = this.coolantPhase
      if (coolMat.uniforms.uIntensity) coolMat.uniforms.uIntensity.value = dutyNorm
    }

    this.updateEnvironmentEffects(dt)

    if (this.cameraLerpActive) {
      const camAlpha = 1.0 - Math.exp(-7.5 * dt)
      this.camera.position.lerp(this.cameraTargetPos, camAlpha)
      this.controls.target.lerp(this.controlsTargetGoal, camAlpha)
      if (
        this.camera.position.distanceTo(this.cameraTargetPos) < 0.015 &&
        this.controls.target.distanceTo(this.controlsTargetGoal) < 0.01
      ) {
        this.camera.position.copy(this.cameraTargetPos)
        this.controls.target.copy(this.controlsTargetGoal)
        this.cameraLerpActive = false
      }
    }

    this.controls.update()
    this.emitCalloutPosition()

    this.renderer.setScissorTest(false)
    this.renderer.setViewport(0, 0, this.width, this.height)
    this.renderer.clear()
    this.renderer.render(this.scene, this.camera)

    const gizmoX = Math.max(0, this.width - GIZMO_SIZE_PX - GIZMO_MARGIN_PX)
    const gizmoY = GIZMO_MARGIN_PX
    this.gizmoCamera.position.copy(this.camera.position).sub(this.controls.target).normalize().multiplyScalar(3.4)
    this.gizmoCamera.lookAt(0, 0, 0)

    this.renderer.setScissorTest(true)
    this.renderer.setViewport(gizmoX, gizmoY, GIZMO_SIZE_PX, GIZMO_SIZE_PX)
    this.renderer.setScissor(gizmoX, gizmoY, GIZMO_SIZE_PX, GIZMO_SIZE_PX)
    this.renderer.clearDepth()
    this.renderer.render(this.gizmoScene, this.gizmoCamera)
    this.renderer.setScissorTest(false)
  }

  dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    if (this.resizeObserver !== null) {
      this.resizeObserver.disconnect()
      this.resizeObserver = null
    }

    const dom = this.renderer?.domElement
    if (dom) {
      dom.removeEventListener('pointerdown', this.onPointerDownBound)
      dom.removeEventListener('pointerup', this.onPointerUpBound)
      dom.removeEventListener('pointermove', this.onPointerMoveBound)
      dom.remove()
    }

    this.controls?.dispose()
    this.controls = null

    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()

    const collectResources = (rootObj: THREE.Object3D) => {
      rootObj.traverse((obj) => {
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

    this.renderer?.dispose()
    this.renderer = null
    this.container = null
    this.moduleSelectCallbacks.clear()
    this.partSelectCallbacks.clear()
    this.partHoverCallbacks.clear()
    this.calloutCallbacks.clear()
  }
}
