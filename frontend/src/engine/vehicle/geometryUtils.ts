import * as THREE from 'three'
import type { DesignCategoryId, DesignPartId } from '../../types/telemetry'
import type { PartVisualBinding, ProportionAnchorMode } from './types'

export interface StructuredPartUserData {
  partId: DesignPartId
  partName: string
  category: DesignCategoryId
  subsystem: string
  subComponentName: string
  explodeVector: THREE.Vector3
  moduleId?: number
  skipPick?: boolean
}

export function createPleatedBootGeometry(
  minRadius = 0.024,
  maxRadius = 0.044,
  halfLength = 0.055,
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(minRadius, -halfLength),
    new THREE.Vector2(maxRadius, -halfLength * 0.8),
    new THREE.Vector2(minRadius * 1.28, -halfLength * 0.5),
    new THREE.Vector2(maxRadius * 0.92, -halfLength * 0.2),
    new THREE.Vector2(minRadius * 1.2, halfLength * 0.12),
    new THREE.Vector2(maxRadius * 0.84, halfLength * 0.44),
    new THREE.Vector2(minRadius * 1.05, halfLength * 0.72),
    new THREE.Vector2(minRadius * 0.92, halfLength),
  ]
  const geom = new THREE.LatheGeometry(pts, 18)
  geom.rotateX(Math.PI / 2)
  return geom
}

export function addWireframeOverlay(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  color: number,
  opacity: number,
  thresholdAngle = 16,
): THREE.LineSegments {
  const edges = new THREE.EdgesGeometry(geometry, thresholdAngle)
  const lineMat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    userData: { baseOpacity: opacity },
  })
  const lines = new THREE.LineSegments(edges, lineMat)
  parent.add(lines)
  return lines
}

export function createPartBinding(
  id: DesignPartId,
  name: string,
  category: DesignCategoryId,
  isLegacyPart: boolean,
  anchorLocal: THREE.Vector3,
): PartVisualBinding {
  return {
    id,
    name,
    category,
    isLegacyPart,
    anchorLocal,
    pickMeshes: [],
    edges: [],
    solidMaterials: [],
    movableEntries: [],
  }
}

export function tagMeshPart(
  mesh: THREE.Mesh,
  partId: DesignPartId,
  partName: string,
  category: DesignCategoryId,
  moduleId?: number,
  subsystem?: string,
  subComponentName?: string,
  explodeVector?: THREE.Vector3,
): void {
  mesh.userData = {
    ...mesh.userData,
    partId,
    partName,
    category,
    ...(subsystem !== undefined ? { subsystem } : {}),
    ...(subComponentName !== undefined ? { subComponentName } : {}),
    ...(explodeVector !== undefined ? { explodeVector: explodeVector.clone() } : {}),
    ...(moduleId !== undefined ? { moduleId } : {}),
  }
}

export function tagSubAssembly(
  rootObj: THREE.Object3D,
  meta: {
    partId: DesignPartId
    partName: string
    category: DesignCategoryId
    subsystem: string
    subComponentName: string
    explodeVector: THREE.Vector3
    moduleId?: number
  },
): void {
  const applyMeta = (target: THREE.Object3D) => {
    target.userData = {
      ...target.userData,
      partId: meta.partId,
      partName: meta.partName,
      category: meta.category,
      ...(target.userData.subsystem === undefined ? { subsystem: meta.subsystem } : {}),
      ...(target.userData.subComponentName === undefined
        ? { subComponentName: meta.subComponentName }
        : {}),
      ...(target.userData.explodeVector === undefined
        ? { explodeVector: meta.explodeVector.clone() }
        : {}),
      ...(meta.moduleId !== undefined && target.userData.moduleId === undefined
        ? { moduleId: meta.moduleId }
        : {}),
    }
  }
  applyMeta(rootObj)
  rootObj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      applyMeta(child)
    }
  })
}

export interface InstanceTransform {
  position: readonly [number, number, number]
  rotation?: readonly [number, number, number]
  scale?: readonly [number, number, number]
}

export function createInstancedGeometryMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  transforms: ReadonlyArray<InstanceTransform>,
): THREE.InstancedMesh {
  const inst = new THREE.InstancedMesh(geometry, material, transforms.length)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i]
    dummy.position.set(t.position[0], t.position[1], t.position[2])
    if (t.rotation) {
      dummy.rotation.set(t.rotation[0], t.rotation[1], t.rotation[2])
    } else {
      dummy.rotation.set(0, 0, 0)
    }
    if (t.scale) {
      dummy.scale.set(t.scale[0], t.scale[1], t.scale[2])
    } else {
      dummy.scale.set(1, 1, 1)
    }
    dummy.updateMatrix()
    inst.setMatrixAt(i, dummy.matrix)
  }
  inst.instanceMatrix.needsUpdate = true
  inst.computeBoundingBox()
  inst.computeBoundingSphere()
  return inst
}

export function createInstancedHexFasteners(
  positions: ReadonlyArray<readonly [number, number, number]>,
  material: THREE.Material,
  radius = 0.01,
  height = 0.012,
): THREE.InstancedMesh {
  const geom = new THREE.CylinderGeometry(radius, radius * 1.16, height, 6)
  const inst = new THREE.InstancedMesh(geom, material, positions.length)
  const dummy = new THREE.Object3D()
  positions.forEach(([x, y, z], idx) => {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, (idx * 0.45) % Math.PI, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    inst.setMatrixAt(idx, dummy.matrix)
  })
  inst.instanceMatrix.needsUpdate = true
  inst.computeBoundingBox()
  inst.computeBoundingSphere()
  return inst
}

export function registerPartGroup(
  binding: PartVisualBinding,
  group: THREE.Object3D,
  explodeOffset: THREE.Vector3,
  anchorMode: ProportionAnchorMode,
  signX = 0,
  signZ = 0,
  subsystem?: string,
  subComponentName?: string,
): void {
  const assembled = group.position.clone()
  const exploded = assembled.clone().add(explodeOffset)
  group.userData = {
    ...group.userData,
    partId: binding.id,
    partName: binding.name,
    category: binding.category,
    ...(subsystem !== undefined ? { subsystem } : {}),
    ...(subComponentName !== undefined ? { subComponentName } : {}),
    explodeVector: explodeOffset.clone(),
    assembledPosition: assembled.clone(),
    explodedPosition: exploded.clone(),
  }
  binding.movableEntries.push({
    obj: group,
    baseAssembledPosition: assembled.clone(),
    baseExplodedPosition: exploded.clone(),
    assembledPosition: assembled,
    explodedPosition: exploded,
    anchorMode,
    signX,
    signZ,
  })
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (child.userData.partId === undefined) {
        tagMeshPart(
          child,
          binding.id,
          binding.name,
          binding.category,
          undefined,
          subsystem,
          subComponentName,
          explodeOffset,
        )
      } else {
        if (subsystem !== undefined && child.userData.subsystem === undefined) {
          child.userData.subsystem = subsystem
        }
        if (subComponentName !== undefined && child.userData.subComponentName === undefined) {
          child.userData.subComponentName = subComponentName
        }
        if (child.userData.explodeVector === undefined) {
          child.userData.explodeVector = explodeOffset.clone()
        }
      }
      binding.pickMeshes.push(child)
    } else if (child instanceof THREE.LineSegments) {
      binding.edges.push(child)
    }
  })
}

export function appendSubLocalExplode(
  binding: PartVisualBinding,
  subObj: THREE.Object3D,
  explodeVector: THREE.Vector3,
): void {
  const assembled = subObj.position.clone()
  const exploded = assembled.clone().add(explodeVector)
  subObj.userData.assembledPosition = assembled.clone()
  subObj.userData.explodedPosition = exploded.clone()
  binding.movableEntries.push({
    obj: subObj,
    baseAssembledPosition: assembled.clone(),
    baseExplodedPosition: exploded.clone(),
    assembledPosition: assembled,
    explodedPosition: exploded,
    anchorMode: 'sub_local',
  })
}

export interface BodySculptOptions {
  halfWidth: number
  frontStart: number
  frontEnd: number
  frontTaper: number
  rearStart: number
  rearEnd: number
  rearTaper: number
  rockerY: number
  rockerTuck: number
  beltY: number
  creaseY: number
  creaseDepth: number
  tumblehomeTopY?: number
  tumblehomeFactor?: number
  haunchX?: number
  haunchSpan?: number
  haunchFlare?: number
  hoodCrownXMin?: number
  hoodCrownXMax?: number
  hoodCrownLift?: number
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / Math.max(edge1 - edge0, 1e-5), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Applies smooth automotive plan-view nose/tail taper, rocker tuck, side body creases,
 * rear haunch flare, and cabin tumblehome directly to a beveled side-profile extrusion.
 */
export function sculptBodyGeometry(
  geom: THREE.BufferGeometry,
  opts: BodySculptOptions,
): THREE.BufferGeometry {
  const pos = geom.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    let y = pos.getY(i)
    const z = pos.getZ(i)
    const signZ = z >= 0 ? 1 : -1
    const absZ = Math.abs(z)
    const normZ = Math.min(absZ / Math.max(opts.halfWidth, 1e-4), 1.0)

    let scaleZ = 1.0

    if (x > opts.frontStart) {
      const f = smoothstep(opts.frontStart, opts.frontEnd, x)
      scaleZ -= opts.frontTaper * f * f
    }

    if (x < opts.rearStart) {
      const r = smoothstep(opts.rearStart, opts.rearEnd, x)
      scaleZ -= opts.rearTaper * r * r
    }

    if (y < opts.rockerY + 0.14) {
      const tuck = 1.0 - smoothstep(opts.rockerY, opts.rockerY + 0.14, y)
      scaleZ -= opts.rockerTuck * tuck
    }

    // Crisp side character crease along flanks
    if (opts.creaseDepth > 0 && normZ > 0.72) {
      const distCrease = Math.abs(y - opts.creaseY)
      if (distCrease < 0.085) {
        const creaseProfile = 1.0 - distCrease / 0.085
        scaleZ -= opts.creaseDepth * creaseProfile * normZ
      }
    }

    // Sculpted rear haunch flare over rear wheel arch
    if (opts.haunchX !== undefined && opts.haunchSpan && opts.haunchFlare && normZ > 0.6) {
      const hx = Math.abs(x - opts.haunchX) / opts.haunchSpan
      if (hx < 1.0 && y > opts.rockerY + 0.1 && y < opts.beltY + 0.06) {
        const bell = Math.cos(hx * Math.PI * 0.5)
        scaleZ += opts.haunchFlare * bell * bell * smoothstep(opts.rockerY + 0.1, opts.beltY, y)
      }
    }

    // Tumblehome inward slope for greenhouse / upper cabin
    if (opts.tumblehomeTopY !== undefined && opts.tumblehomeFactor) {
      const th = smoothstep(opts.beltY, opts.tumblehomeTopY, y)
      scaleZ -= opts.tumblehomeFactor * th
    }

    // Subtle longitudinal hood crown curvature
    if (
      opts.hoodCrownLift &&
      opts.hoodCrownXMin !== undefined &&
      opts.hoodCrownXMax !== undefined &&
      x >= opts.hoodCrownXMin &&
      x <= opts.hoodCrownXMax &&
      y > opts.beltY - 0.16
    ) {
      const centerFactor = 1.0 - normZ * normZ
      const xEnv =
        smoothstep(opts.hoodCrownXMin, opts.hoodCrownXMin + 0.25, x) *
        (1.0 - smoothstep(opts.hoodCrownXMax - 0.25, opts.hoodCrownXMax, x))
      y += opts.hoodCrownLift * centerFactor * xEnv
    }

    pos.setXYZ(i, x, y, signZ * absZ * Math.max(0.25, scaleZ))
  }
  pos.needsUpdate = true
  geom.computeVertexNormals()
  return geom
}

export interface LoftStation {
  x: number
  /** Points in (y, z) for the +Z half profile from bottom centerline out to flank and up to roof center. */
  halfProfile: ReadonlyArray<readonly [number, number]>
}

/**
 * Generates a symmetric multi-station lofted shell mesh (both +Z and -Z flanks)
 * for sculpted roofs, fastback tails, hood power-domes, and ducktail spoilers.
 */
export function createSymmetricLoftGeometry(stations: readonly LoftStation[]): THREE.BufferGeometry {
  const numStations = stations.length
  const profileLen = stations[0]?.halfProfile.length ?? 0
  if (numStations < 2 || profileLen < 2) {
    return new THREE.BufferGeometry()
  }

  // Full cross-section mirrors halfProfile: +Z side (0..profileLen-1) then -Z side reversed
  const ringPts = profileLen * 2 - 2
  const positions: number[] = []
  const indices: number[] = []

  for (let s = 0; s < numStations; s++) {
    const st = stations[s]
    for (let p = 0; p < profileLen; p++) {
      positions.push(st.x, st.halfProfile[p][0], st.halfProfile[p][1])
    }
    for (let p = profileLen - 2; p >= 1; p--) {
      positions.push(st.x, st.halfProfile[p][0], -st.halfProfile[p][1])
    }
  }

  for (let s = 0; s < numStations - 1; s++) {
    const row0 = s * ringPts
    const row1 = (s + 1) * ringPts
    for (let k = 0; k < ringPts; k++) {
      const kNext = (k + 1) % ringPts
      const a = row0 + k
      const b = row1 + k
      const c = row1 + kNext
      const d = row0 + kNext
      indices.push(a, b, d)
      indices.push(b, c, d)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setIndex(indices)
  geom.computeVertexNormals()
  return geom
}

export interface WheelArchFlareOptions {
  centerX: number
  centerY: number
  zSide: number
  trackHalfZ: number
  innerRadius: number
  outerRadius: number
  depthZ: number
  squared?: boolean
}

/**
 * Builds sculpted wheel-arch cladding or flared fender lips (rounded or squared trapezoidal).
 */
export function createWheelArchCladding(opts: WheelArchFlareOptions): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  const { innerRadius, outerRadius, squared = false } = opts

  if (squared) {
    const angStart = Math.PI + 0.14
    const angEnd = -0.14
    const steps = 12
    for (let i = 0; i <= steps; i++) {
      const a = angStart + ((angEnd - angStart) * i) / steps
      const px = Math.cos(a) * innerRadius
      const py = Math.sin(a) * innerRadius
      if (i === 0) shape.moveTo(px, py)
      else shape.lineTo(px, py)
    }
    shape.lineTo(outerRadius * 1.04, -outerRadius * 0.12)
    shape.lineTo(outerRadius * 0.88, outerRadius * 0.72)
    shape.lineTo(outerRadius * 0.44, outerRadius * 0.99)
    shape.lineTo(-outerRadius * 0.44, outerRadius * 0.99)
    shape.lineTo(-outerRadius * 0.88, outerRadius * 0.72)
    shape.lineTo(-outerRadius * 1.04, -outerRadius * 0.12)
    shape.closePath()
  } else {
    shape.absarc(0, 0, outerRadius, -0.12, Math.PI + 0.12, false)
    shape.absarc(0, 0, innerRadius, Math.PI + 0.14, -0.14, true)
    shape.closePath()
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: opts.depthZ,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 18,
  })
  geom.translate(
    opts.centerX,
    opts.centerY,
    opts.zSide > 0 ? opts.trackHalfZ - opts.depthZ * 0.45 : -opts.trackHalfZ - opts.depthZ * 0.55,
  )
  return geom
}

/**
 * Builds an angled A/B/C/D pillar beam connecting waist and roof coordinates with rectangular bevel.
 */
export function createPillarBeam(
  pBottom: THREE.Vector3,
  pTop: THREE.Vector3,
  widthX: number,
  thicknessZ: number,
): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(pTop, pBottom)
  const len = dir.length()
  const shape = new THREE.Shape()
  const hw = widthX * 0.5
  const ht = thicknessZ * 0.5
  shape.moveTo(-hw, -ht)
  shape.lineTo(hw, -ht)
  shape.lineTo(hw, ht)
  shape.lineTo(-hw, ht)
  shape.closePath()

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: len,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 1,
  })
  geom.translate(0, 0, -len * 0.5)
  geom.rotateX(-Math.PI / 2)

  const mid = new THREE.Vector3().addVectors(pBottom, pTop).multiplyScalar(0.5)
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize(),
  )
  const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1))
  geom.applyMatrix4(mat)
  return geom
}

/**
 * Builds a custom sculpted teardrop wing mirror + mounting stalk for left/right sides.
 */
export function createWingMirror(
  x: number,
  y: number,
  zSide: number,
  waistHalfZ: number,
  compact = false,
): THREE.Group {
  const group = new THREE.Group()
  const scale = compact ? 0.86 : 1.0

  const podShape = new THREE.Shape()
  podShape.moveTo(0.08 * scale, -0.025 * scale)
  podShape.quadraticCurveTo(0.11 * scale, 0.02 * scale, 0.04 * scale, 0.048 * scale)
  podShape.lineTo(-0.075 * scale, 0.044 * scale)
  podShape.quadraticCurveTo(-0.095 * scale, 0.0, -0.065 * scale, -0.036 * scale)
  podShape.closePath()

  const podGeom = new THREE.ExtrudeGeometry(podShape, {
    depth: 0.125 * scale,
    bevelEnabled: true,
    bevelThickness: 0.014 * scale,
    bevelSize: 0.012 * scale,
    bevelSegments: 2,
    curveSegments: 12,
  })
  const zOffset = zSide > 0 ? waistHalfZ + 0.035 : -waistHalfZ - 0.035 - 0.125 * scale
  podGeom.translate(x, y, zOffset)

  const stalkGeom = new THREE.BoxGeometry(0.075 * scale, 0.024 * scale, 0.065 * scale)
  stalkGeom.translate(x + 0.015 * scale, y - 0.032 * scale, zSide * (waistHalfZ + 0.015))

  group.userData.geometries = [podGeom, stalkGeom]
  return group
}

/**
 * Builds a smooth swept light-blade tube along 3D anchor points for DRLs and rear light bars.
 */
export function createSweptLightBlade(
  pts: ReadonlyArray<readonly [number, number, number]>,
  radius = 0.014,
): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
  return new THREE.TubeGeometry(curve, 24, radius, 8, false)
}

/**
 * Builds an extruded anodized roof rail profile along X at ±roofZ.
 */
export function createRoofRailGeometry(
  xFront: number,
  xRear: number,
  yRoof: number,
  zRail: number,
  height = 0.038,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(xRear, yRoof - 0.01)
  shape.lineTo(xRear + 0.1, yRoof + height)
  shape.lineTo(xFront - 0.1, yRoof + height)
  shape.lineTo(xFront, yRoof - 0.01)
  shape.lineTo(xFront - 0.05, yRoof - 0.01)
  shape.lineTo(xFront - 0.13, yRoof + height * 0.45)
  shape.lineTo(xRear + 0.13, yRoof + height * 0.45)
  shape.lineTo(xRear + 0.05, yRoof - 0.01)
  shape.closePath()

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 1,
  })
  geom.translate(0, 0, zRail - 0.013)
  return geom
}

/**
 * Builds a sculpted rear spoiler / ducktail profile across Z width.
 */
export function createSpoilerGeometry(
  profilePts: ReadonlyArray<readonly [number, number]>,
  spanZ: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  profilePts.forEach(([x, y], idx) => {
    if (idx === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  })
  shape.closePath()
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: spanZ,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
  })
  geom.translate(0, 0, -spanZ * 0.5)
  return geom
}

/**
 * Builds a front or rear molded bumper beam + lower lip contour spanning Z.
 */
export function createBumperContourGeometry(
  profilePts: ReadonlyArray<readonly [number, number]>,
  spanZ: number,
  taperX = 0.08,
): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  profilePts.forEach(([x, y], idx) => {
    if (idx === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  })
  shape.closePath()
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: spanZ,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.015,
    bevelSegments: 2,
  })
  geom.translate(0, 0, -spanZ * 0.5)
  const pos = geom.attributes.position
  const halfSpan = Math.max(spanZ * 0.5, 1e-4)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const ratio = Math.min(Math.abs(z) / halfSpan, 1)
    const signX = x >= 0 ? 1 : -1
    pos.setX(i, x - signX * taperX * ratio * ratio)
  }
  pos.needsUpdate = true
  geom.computeVertexNormals()
  return geom
}
