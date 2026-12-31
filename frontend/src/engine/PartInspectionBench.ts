import * as THREE from 'three'
import type {
  BenchBoxDimensionsMm,
  DesignPartId,
  PartBenchSceneInfo,
} from '../types/telemetry'
import type { VehicleRig } from './vehicle/types'

export type BenchCameraPreset = 'iso' | 'front' | 'side' | 'top' | 'underbody'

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
  isShaderModule: boolean
}

interface ClonedEdgeRecord {
  line: THREE.LineSegments
  subComponentName: string
  baseColorHex: number
  baseOpacity: number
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
  ipm_rotor: ['rotor', 'shaft'],
  rotor_bearings: ['motor housing', 'split cast-al'],
  rotor_resolver: ['subframe mount', 'bushing'],
  input_pinion: ['helical', 'gearset'],
  bull_gearset: ['helical', 'gearset'],
  diff_carrier: ['differential', 'carrier', 'cage'],
  park_pawl_seals: ['gearbox housing', 'half-shaft', 'boot'],
  igbt_bridge: ['igbt', 'mosfet', 'power module'],
  dc_link_caps: ['dc-link', 'capacitor'],
  gate_driver_pcb: ['gate driver', 'control pcb'],
  hall_current_sensors: ['inverter cover', 'finned'],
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
 * Clones the selected part's hardware subtree safely without mutating the vehicle rig.
 */
export class PartInspectionBench {
  readonly group = new THREE.Group()

  private readonly turntableGroup = new THREE.Group()
  private readonly partHolderGroup = new THREE.Group()
  private readonly cadOverlayGroup = new THREE.Group()

  private activePartId: DesignPartId | null = null
  private boxCenter = new THREE.Vector3(0, 0.25, 0)
  private boxSize = new THREE.Vector3(1, 0.4, 1)
  private liveDimensionsMm: BenchBoxDimensionsMm = {
    lengthMm: 0,
    widthMm: 0,
    heightMm: 0,
  }
  private subComponentNames3D: string[] = []

  private clonedMeshes: ClonedMeshRecord[] = []
  private clonedEdges: ClonedEdgeRecord[] = []
  private badgeEntries: DimensionBadgeEntry[] = []

  private ownedGeometries: THREE.BufferGeometry[] = []
  private ownedMaterials: THREE.Material[] = []
  private ownedTextures: THREE.Texture[] = []

  private highlightedQuery: string | null = null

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

  enter(partId: DesignPartId, rig: VehicleRig, aspect = 1.5, fovDeg = 42): BenchEnterResult {
    this.clear()
    this.activePartId = partId
    this.group.visible = true

    const binding = rig.parts[partId]
    const topEntries = binding.movableEntries.filter((e) => e.anchorMode !== 'sub_local')
    const visibleTop = topEntries.filter((e) => e.obj.visible)
    const chosenEntries = visibleTop.length > 0 ? visibleTop : topEntries

    rig.root.updateMatrixWorld(true)
    const invRigRoot = rig.root.matrixWorld.clone().invert()

    const subNamesSet = new Set<string>()

    for (const entry of chosenEntries) {
      const cloned = entry.obj.clone(true)
      cloned.visible = true

      // Normalize to pure assembled coordinates (strip active full-vehicle explode offset)
      if (entry.obj.parent === rig.root || entry.obj.parent === null) {
        cloned.position.copy(entry.assembledPosition)
      } else {
        entry.obj.parent.updateMatrixWorld(true)
        const parentRel = invRigRoot.clone().multiply(entry.obj.parent.matrixWorld)
        const localMat = new THREE.Matrix4().compose(
          entry.assembledPosition,
          cloned.quaternion,
          cloned.scale,
        )
        parentRel.multiply(localMat)
        parentRel.decompose(cloned.position, cloned.quaternion, cloned.scale)
      }

      this.normalizeCloneTree(cloned, subNamesSet)
      this.partHolderGroup.add(cloned)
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
    this.partHolderGroup.updateMatrixWorld(true)

    const centeredBox = this.computeTightHardwareBox(this.partHolderGroup)
    centeredBox.getSize(this.boxSize)
    centeredBox.getCenter(this.boxCenter)

    this.liveDimensionsMm = {
      lengthMm: Math.max(1, Math.round(this.boxSize.x * 1000)),
      widthMm: Math.max(1, Math.round(this.boxSize.z * 1000)),
      heightMm: Math.max(1, Math.round(this.boxSize.y * 1000)),
    }
    this.subComponentNames3D = Array.from(subNamesSet)

    this.buildMacroTurntable()
    this.buildCadWireframeAndDimensions(centeredBox)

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

  private normalizeCloneTree(rootObj: THREE.Object3D, subNamesSet: Set<string>): void {
    rootObj.traverse((obj) => {
      if (obj !== rootObj && obj.userData.assembledPosition instanceof THREE.Vector3) {
        obj.position.copy(obj.userData.assembledPosition)
      }

      if (obj instanceof THREE.Mesh) {
        if (obj.userData.skipPick === true) {
          obj.visible = false
          return
        }
        obj.visible = true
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
        let isShaderModule = false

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
          baseEmissiveIntensity = origMat.userData.baseEmissiveHex ? 0.25 : 0.0
          baseTransparent = Boolean(origMat.userData.baseTransparent)
          baseOpacity =
            typeof origMat.userData.baseOpacity === 'number' ? origMat.userData.baseOpacity : 1.0
          baseDepthWrite =
            typeof origMat.userData.baseDepthWrite === 'boolean'
              ? origMat.userData.baseDepthWrite
              : !baseTransparent

          stdClone.color.setHex(baseColorHex)
          stdClone.emissive.setHex(baseEmissiveHex)
          stdClone.emissiveIntensity = baseEmissiveIntensity
          stdClone.transparent = baseTransparent
          stdClone.opacity = baseOpacity
          stdClone.depthWrite = baseDepthWrite
          obj.material = stdClone
          clonedMat = stdClone
          this.ownedMaterials.push(stdClone)
        } else if (origMat instanceof THREE.ShaderMaterial) {
          const shClone = origMat.clone()
          if (shClone.uniforms.uDimmed) shClone.uniforms.uDimmed.value = 0.0
          if (shClone.uniforms.uSelected) shClone.uniforms.uSelected.value = 0.0
          obj.material = shClone
          clonedMat = shClone
          isShaderModule = true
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
          isShaderModule,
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

  private computeTightHardwareBox(rootObj: THREE.Object3D): THREE.Box3 {
    const box = new THREE.Box3()
    const temp = new THREE.Box3()
    rootObj.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.visible) {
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

    // Outer machined chamfered platter disc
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

    // Inner recessed metrology top deck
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

    // Soft contact AO shadow directly beneath isolated hardware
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

    // Concentric calibration rings + perimeter 10-deg degree ticks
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

    // Orthogonal X / Z crosshairs + 36 perimeter azimuth ticks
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

    // Subtle full bounding box outline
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

    // Crisp CAD corner brackets on all 8 bounding vertices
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

    // Orthogonal L x W x H millimeter dimension rails + extension witness lines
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

    // L-axis (X): front bottom rail at y = minY, z = maxZ + offset
    const lz = maxZ + offset
    const lPts = [
      new THREE.Vector3(minX, minY, lz),
      new THREE.Vector3(maxX, minY, lz),
      new THREE.Vector3(minX, minY, maxZ + gap),
      new THREE.Vector3(minX, minY, lz + gap * 1.4),
      new THREE.Vector3(maxX, minY, maxZ + gap),
      new THREE.Vector3(maxX, minY, lz + gap * 1.4),
      // End chevron ticks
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

    // W-axis (Z): right bottom rail at y = minY, x = maxX + offset
    const wx = maxX + offset
    const wPts = [
      new THREE.Vector3(wx, minY, minZ),
      new THREE.Vector3(wx, minY, maxZ),
      new THREE.Vector3(maxX + gap, minY, minZ),
      new THREE.Vector3(wx + gap * 1.4, minY, minZ),
      new THREE.Vector3(maxX + gap, minY, maxZ),
      new THREE.Vector3(wx + gap * 1.4, minY, maxZ),
      // End chevron ticks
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

    // H-axis (Y): vertical rail at front-left corner x = minX - offset, z = maxZ
    const hx = minX - offset
    const hPts = [
      new THREE.Vector3(hx, minY, maxZ),
      new THREE.Vector3(hx, maxY, maxZ),
      new THREE.Vector3(minX - gap, minY, maxZ),
      new THREE.Vector3(hx - gap * 1.4, minY, maxZ),
      new THREE.Vector3(minX - gap, maxY, maxZ),
      new THREE.Vector3(hx - gap * 1.4, maxY, maxZ),
      // End chevron ticks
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

    // Millimeter dimension callout sprites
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
      } else if (mat instanceof THREE.ShaderMaterial && rec.isShaderModule) {
        if (mat.uniforms.uDimmed) {
          mat.uniforms.uDimmed.value = matched ? 0.0 : 0.88
        }
        if (mat.uniforms.uSelected) {
          mat.uniforms.uSelected.value = matched ? 0.95 : 0.0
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
      } else if (mat instanceof THREE.ShaderMaterial && rec.isShaderModule) {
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

  update(camera: THREE.Camera, target: THREE.Vector3): void {
    if (this.activePartId === null || this.badgeEntries.length === 0) return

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
    this.group.visible = false

    this.turntableGroup.clear()
    this.partHolderGroup.clear()
    this.cadOverlayGroup.clear()
    this.clonedMeshes = []
    this.clonedEdges = []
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
