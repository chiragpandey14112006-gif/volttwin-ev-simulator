import * as THREE from 'three'
import type { WheelSpokeStyle } from '../../types/telemetry'
import { createInstancedGeometryMesh, tagMeshPart, type InstanceTransform } from './geometryUtils'
import { makeEpdmTireRubberMat, makeMachinedBilletSteelMat } from './materials'
import type { VehicleRig } from './types'

const CHASSIS_SUBSYSTEM = 'Chassis/Suspension/Brakes'

function createBladeShape(
  innerR: number,
  outerR: number,
  innerHalfW: number,
  outerHalfW: number,
  skewRad = 0,
): THREE.Shape {
  const shape = new THREE.Shape()
  const cosS = Math.cos(skewRad)
  const sinS = Math.sin(skewRad)
  const rot = (x: number, y: number): [number, number] => [
    x * cosS - y * sinS,
    x * sinS + y * cosS,
  ]
  const [x1, y1] = rot(-innerHalfW, innerR)
  const [x2, y2] = rot(innerHalfW, innerR)
  const [x3, y3] = rot(outerHalfW, outerR)
  const [x4, y4] = rot(-outerHalfW, outerR)
  shape.moveTo(x1, y1)
  shape.lineTo(x2, y2)
  shape.lineTo(x3, y3)
  shape.lineTo(x4, y4)
  shape.closePath()
  return shape
}

/**
 * Generates a high-detail radial EV tire geometry with multi-step bead,
 * curved sidewall bulge, rim-protector rib, and recessed circumferential tread grooves.
 */
export function createDetailedTireProfileGeometry(
  rimRadius = 0.214,
  outerRadius = 0.345,
  halfWidth = 0.114,
  radialSegments = 48,
): THREE.LatheGeometry {
  const midShoulderR = rimRadius + (outerRadius - rimRadius) * 0.78
  const treadHalfW = halfWidth * 0.76
  const tireProfile = [
    new THREE.Vector2(rimRadius, -halfWidth * 0.93),
    new THREE.Vector2(rimRadius + 0.012, -halfWidth * 0.98),
    new THREE.Vector2(rimRadius + 0.032, -halfWidth),
    new THREE.Vector2(midShoulderR, -halfWidth * 0.95),
    new THREE.Vector2(outerRadius - 0.004, -treadHalfW),
    new THREE.Vector2(outerRadius, -treadHalfW * 0.88),
    new THREE.Vector2(outerRadius, -0.038),
    new THREE.Vector2(outerRadius - 0.0045, -0.033),
    new THREE.Vector2(outerRadius, -0.027),
    new THREE.Vector2(outerRadius, -0.008),
    new THREE.Vector2(outerRadius - 0.004, -0.004),
    new THREE.Vector2(outerRadius, 0.0),
    new THREE.Vector2(outerRadius, 0.027),
    new THREE.Vector2(outerRadius - 0.0045, 0.033),
    new THREE.Vector2(outerRadius, 0.038),
    new THREE.Vector2(outerRadius, treadHalfW * 0.88),
    new THREE.Vector2(outerRadius - 0.004, treadHalfW),
    new THREE.Vector2(midShoulderR, halfWidth * 0.95),
    new THREE.Vector2(rimRadius + 0.032, halfWidth),
    new THREE.Vector2(rimRadius + 0.012, halfWidth * 0.98),
    new THREE.Vector2(rimRadius, halfWidth * 0.93),
    new THREE.Vector2(rimRadius, -halfWidth * 0.93),
  ]
  const geom = new THREE.LatheGeometry(tireProfile, radialSegments)
  geom.rotateX(Math.PI / 2)
  geom.computeVertexNormals()
  return geom
}

function addLugAndValveHardware(
  group: THREE.Group,
  zFace: number,
  side: number,
  lugMat: THREE.Material,
  capMat: THREE.Material,
  lugCount = 5,
  radiusPCD = 0.046,
): void {
  const registerHw = (mesh: THREE.Mesh, subName: string) => {
    mesh.userData.skipPick = true
    tagMeshPart(
      mesh,
      'tyres_hubs',
      'Tyres & Wheel Hubs',
      'chassis_brakes',
      undefined,
      CHASSIS_SUBSYSTEM,
      subName,
      new THREE.Vector3(0, 0, side * 0.36),
    )
    group.add(mesh)
  }

  // Conical lug seats + hex lug nuts
  const lugGeom = new THREE.CylinderGeometry(0.0068, 0.0088, 0.015, 6)
  lugGeom.rotateX(Math.PI / 2)
  const nutTransforms: InstanceTransform[] = []
  for (let i = 0; i < lugCount; i++) {
    const a = (i * Math.PI * 2) / lugCount
    nutTransforms.push({
      position: [Math.cos(a) * radiusPCD, Math.sin(a) * radiusPCD, zFace + side * 0.006],
      rotation: [0, 0, a],
    })
  }
  registerHw(
    createInstancedGeometryMesh(lugGeom, lugMat, nutTransforms),
    `${lugCount}-Lug Alloy Wheel Hardware`,
  )

  // Multi-tier machined center hub cap + chamfered collar ring
  const collarGeom = new THREE.TorusGeometry(0.031, 0.0038, 8, 24)
  collarGeom.translate(0, 0, zFace + side * 0.006)
  registerHw(new THREE.Mesh(collarGeom, lugMat), 'Center Hub Collar Ring')

  const centerCapGeom = new THREE.CylinderGeometry(0.025, 0.029, 0.017, 24)
  centerCapGeom.rotateX(Math.PI / 2)
  const cap = new THREE.Mesh(centerCapGeom, capMat)
  cap.position.set(0, 0, zFace + side * 0.007)
  registerHw(cap, 'Machined Center Bore Cap')

  // Angled TPMS metal valve stem + cap near outer barrel drop-well
  const valveAngle = 0.62
  const valveR = 0.186
  const valveMat = makeMachinedBilletSteelMat(0xc4cdd9)
  const stemGeom = new THREE.CylinderGeometry(0.0032, 0.0042, 0.024, 10)
  stemGeom.rotateX(Math.PI / 2)
  const stem = new THREE.Mesh(stemGeom, valveMat)
  stem.position.set(
    Math.cos(valveAngle) * valveR,
    Math.sin(valveAngle) * valveR,
    zFace + side * 0.01,
  )
  stem.rotation.z = valveAngle
  registerHw(stem, 'TPMS Aluminum Valve Stem')

  const valveCapGeom = new THREE.CylinderGeometry(0.0044, 0.0044, 0.007, 8)
  valveCapGeom.rotateX(Math.PI / 2)
  const valveCap = new THREE.Mesh(valveCapGeom, capMat)
  valveCap.position.set(
    Math.cos(valveAngle) * valveR,
    Math.sin(valveAngle) * valveR,
    zFace + side * 0.022,
  )
  registerHw(valveCap, 'Knurled Valve Cap')
}

function addSidewallAndTreadDetails(
  group: THREE.Group,
  style: WheelSpokeStyle,
  zFace: number,
  side: number,
  alloyMat: THREE.Material,
): void {
  const rubberDetailMat = makeEpdmTireRubberMat()
  const isRugged = style === 'rugged_6spoke' || style === 'compact_steel_cap'

  const registerTirePart = (mesh: THREE.Mesh, subName: string) => {
    mesh.userData.skipPick = true
    tagMeshPart(
      mesh,
      'tyres_hubs',
      'Tyres & Wheel Hubs',
      'chassis_brakes',
      undefined,
      CHASSIS_SUBSYSTEM,
      subName,
      new THREE.Vector3(0, 0, side * 0.36),
    )
    group.add(mesh)
  }

  // Rim-protector sidewall step ring
  const beadLipGeom = new THREE.TorusGeometry(0.214, 0.007, 8, 36)
  beadLipGeom.translate(0, 0, side * 0.104)
  registerTirePart(new THREE.Mesh(beadLipGeom, rubberDetailMat), 'Sidewall Rim-Protector Bead')

  // Precision machined outer barrel flange lip
  const rimFlangeGeom = new THREE.TorusGeometry(0.21, 0.006, 8, 36)
  rimFlangeGeom.translate(0, 0, zFace + side * 0.014)
  registerTirePart(new THREE.Mesh(rimFlangeGeom, alloyMat), 'Machined Rim Flange Lip')

  // Shoulder tread rib blocks (aggressive staggered blocks for off-road/steel, sleek low-RR ribs for road/aero)
  const ribCount = isRugged ? 24 : 32
  const ribGeom = isRugged
    ? new THREE.BoxGeometry(0.024, 0.009, 0.036)
    : new THREE.BoxGeometry(0.014, 0.0055, 0.028)
  const ribTransforms: InstanceTransform[] = []
  for (let i = 0; i < ribCount; i++) {
    const angle = (i * Math.PI * 2) / ribCount
    for (const zShoulder of [-0.072, 0.072]) {
      const stagger = zShoulder > 0 ? 0.06 : 0
      const a = angle + stagger
      ribTransforms.push({
        position: [Math.cos(a) * 0.3435, Math.sin(a) * 0.3435, zShoulder],
        rotation: [0, 0, a - Math.PI / 2],
      })
    }
  }
  registerTirePart(
    createInstancedGeometryMesh(ribGeom, rubberDetailMat, ribTransforms),
    isRugged ? 'All-Terrain Shoulder Tread Blocks' : 'Low-RR Shoulder Tread Ribs',
  )
}

/**
 * Generates distinct 3D OEM wheel spoke & tire detail geometry matching the active wheel package
 * (Aero Turbine, 5-Twin Split Alloy, Flush Aero Disc, Compact Urban Alloy, Steel Cap, Rugged 6-Spoke)
 * using GPU InstancedMesh spokes, lug nuts, center hub cap, sidewall beads, tread ribs, and valve stems.
 */
export function buildWheelSpokesForStyle(
  style: WheelSpokeStyle,
  alloyMat: THREE.Material,
  accentMat: THREE.Material,
  side: number,
): THREE.Group {
  const group = new THREE.Group()
  group.userData.isSpokesGroup = true
  const zFace = side * 0.072

  const registerSpokeObj = (mesh: THREE.Mesh, subName = 'Sculpted OEM Alloy Wheel Spokes') => {
    mesh.userData.skipPick = true
    tagMeshPart(
      mesh,
      'tyres_hubs',
      'Tyres & Wheel Hubs',
      'chassis_brakes',
      undefined,
      CHASSIS_SUBSYSTEM,
      subName,
      new THREE.Vector3(0, 0, side * 0.36),
    )
    group.add(mesh)
    return mesh
  }

  const addSpokeMesh = (geom: THREE.BufferGeometry, mat: THREE.Material = alloyMat) =>
    registerSpokeObj(new THREE.Mesh(geom, mat))

  const addInstancedSpokes = (
    geom: THREE.BufferGeometry,
    transforms: ReadonlyArray<InstanceTransform>,
    mat: THREE.Material = alloyMat,
    subName = 'Sculpted OEM Alloy Wheel Spokes',
  ) => registerSpokeObj(createInstancedGeometryMesh(geom, mat, transforms), subName)

  let lugCount = 5

  if (style === 'aero_turbine_5') {
    const bladeShape = createBladeShape(0.052, 0.205, 0.015, 0.034, 0.26)
    const bladeGeom = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    })
    bladeGeom.translate(0, 0, zFace - 0.009)

    const insertShape = createBladeShape(0.066, 0.196, 0.012, 0.025, -0.06)
    const insertGeom = new THREE.ExtrudeGeometry(insertShape, {
      depth: 0.011,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 1,
    })
    insertGeom.translate(0, 0, zFace - 0.005)

    const bladeTransforms: InstanceTransform[] = []
    const vaneTransforms: InstanceTransform[] = []
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5
      bladeTransforms.push({ position: [0, 0, 0], rotation: [0, 0, a] })
      vaneTransforms.push({ position: [0, 0, 0], rotation: [0, 0, a + 0.31] })
    }
    addInstancedSpokes(bladeGeom, bladeTransforms, alloyMat, 'Aero Turbine Blades')
    addInstancedSpokes(insertGeom, vaneTransforms, accentMat, 'Aero Contrast Vanes')

    const lipGeom = new THREE.TorusGeometry(0.198, 0.0085, 8, 32)
    lipGeom.translate(0, 0, zFace)
    addSpokeMesh(lipGeom, accentMat)
  } else if (style === 'twin_blade_sport') {
    const spokeShape = createBladeShape(0.05, 0.203, 0.011, 0.0075, 0.0)
    const strutGeom = new THREE.ExtrudeGeometry(spokeShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.0035,
      bevelSize: 0.0025,
      bevelSegments: 2,
    })
    strutGeom.translate(0, 0, zFace - 0.009)

    const bridgeShape = createBladeShape(0.054, 0.088, 0.016, 0.022, 0.0)
    const bridgeGeom = new THREE.ExtrudeGeometry(bridgeShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 1,
    })
    bridgeGeom.translate(0, 0, zFace - 0.007)

    const strutTransforms: InstanceTransform[] = []
    const bridgeTransforms: InstanceTransform[] = []
    for (let s = 0; s < 5; s++) {
      const baseAngle = (s * Math.PI * 2) / 5
      bridgeTransforms.push({ position: [0, 0, 0], rotation: [0, 0, baseAngle] })
      for (const offset of [-0.155, 0.155]) {
        strutTransforms.push({ position: [0, 0, 0], rotation: [0, 0, baseAngle + offset] })
      }
    }
    addInstancedSpokes(bridgeGeom, bridgeTransforms, accentMat, '5-Spoke Split Y-Root')
    addInstancedSpokes(strutGeom, strutTransforms, alloyMat, '5-Spoke Split Twin Struts')

    const outerRing = new THREE.TorusGeometry(0.202, 0.008, 8, 32)
    outerRing.translate(0, 0, zFace)
    addSpokeMesh(outerRing)
  } else if (style === 'urban_spiral_4') {
    const spiralShape = createBladeShape(0.048, 0.204, 0.022, 0.046, 0.34)
    const spiralGeom = new THREE.ExtrudeGeometry(spiralShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    })
    spiralGeom.translate(0, 0, zFace - 0.008)

    const pocketShape = createBladeShape(0.072, 0.19, 0.01, 0.018, -0.18)
    const pocketGeom = new THREE.ExtrudeGeometry(pocketShape, {
      depth: 0.01,
      bevelEnabled: false,
    })
    pocketGeom.translate(0, 0, zFace - 0.005)

    const spiralTransforms: InstanceTransform[] = []
    const pocketTransforms: InstanceTransform[] = []
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI * 2) / 4
      spiralTransforms.push({ position: [0, 0, 0], rotation: [0, 0, a] })
      pocketTransforms.push({ position: [0, 0, 0], rotation: [0, 0, a + Math.PI / 4] })
    }
    addInstancedSpokes(spiralGeom, spiralTransforms, alloyMat, 'Compact Urban 4-Spiral Alloy')
    addInstancedSpokes(pocketGeom, pocketTransforms, accentMat, 'Urban Aero Pocket Trim')

    const accentCap = new THREE.CylinderGeometry(0.062, 0.068, 0.024, 20)
    accentCap.rotateX(Math.PI / 2)
    accentCap.translate(0, 0, zFace - side * 0.002)
    addSpokeMesh(accentCap, accentMat)
  } else if (style === 'flush_aero_disc') {
    const discFaceGeom = new THREE.CylinderGeometry(0.198, 0.198, 0.008, 32)
    discFaceGeom.rotateX(Math.PI / 2)
    discFaceGeom.translate(0, 0, zFace - side * 0.003)
    addSpokeMesh(discFaceGeom, accentMat)

    const slotFinGeom = new THREE.BoxGeometry(0.011, 0.148, 0.016)
    const strutTransforms: InstanceTransform[] = []
    for (let i = 0; i < 7; i++) {
      const baseAngle = (i * Math.PI * 2) / 7
      for (const splay of [-0.14, 0.14]) {
        const angle = baseAngle + splay
        strutTransforms.push({
          position: [Math.sin(angle) * 0.126, Math.cos(angle) * 0.126, zFace],
          rotation: [0, 0, -angle * 0.92],
        })
      }
    }
    addInstancedSpokes(slotFinGeom, strutTransforms, alloyMat, 'Flush Aero Cooling Struts')

    const innerWebRing = new THREE.TorusGeometry(0.092, 0.007, 8, 30)
    innerWebRing.translate(0, 0, zFace + side * 0.003)
    addSpokeMesh(innerWebRing, accentMat)

    const aeroRimLip = new THREE.TorusGeometry(0.201, 0.01, 8, 32)
    aeroRimLip.translate(0, 0, zFace + side * 0.002)
    addSpokeMesh(aeroRimLip, alloyMat)
  } else if (style === 'compact_steel_cap') {
    const steelDishGeom = new THREE.CylinderGeometry(0.196, 0.184, 0.012, 28)
    steelDishGeom.rotateX(Math.PI / 2)
    steelDishGeom.translate(0, 0, zFace - side * 0.006)
    addSpokeMesh(steelDishGeom, accentMat)

    const starShape = createBladeShape(0.044, 0.196, 0.026, 0.018, 0.0)
    const starGeom = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.002,
      bevelSegments: 1,
    })
    starGeom.translate(0, 0, zFace - 0.006)
    const starTransforms: InstanceTransform[] = []
    for (let i = 0; i < 5; i++) {
      starTransforms.push({ position: [0, 0, 0], rotation: [0, 0, (i * Math.PI * 2) / 5] })
    }
    addInstancedSpokes(starGeom, starTransforms, alloyMat, 'Stamped Steel Wheel Ribs')

    const ventRing = new THREE.TorusGeometry(0.145, 0.007, 8, 28)
    ventRing.translate(0, 0, zFace + side * 0.002)
    addSpokeMesh(ventRing, alloyMat)

    const domeGeom = new THREE.CylinderGeometry(0.068, 0.078, 0.02, 20)
    domeGeom.rotateX(Math.PI / 2)
    domeGeom.translate(0, 0, zFace - side * 0.001)
    addSpokeMesh(domeGeom, accentMat)
  } else {
    lugCount = 6
    const heavyShape = createBladeShape(0.052, 0.198, 0.02, 0.016, 0.0)
    const heavyGeom = new THREE.ExtrudeGeometry(heavyShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    })
    heavyGeom.translate(0, 0, zFace - 0.01)

    const heavyTransforms: InstanceTransform[] = []
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI * 2) / 6
      heavyTransforms.push({ position: [0, 0, 0], rotation: [0, 0, angle] })
    }
    addInstancedSpokes(heavyGeom, heavyTransforms, alloyMat, 'Rugged 6-Spoke Off-Road Alloy')

    const beadlockGeom = new THREE.TorusGeometry(0.205, 0.014, 10, 28)
    beadlockGeom.translate(0, 0, zFace + side * 0.006)
    addSpokeMesh(beadlockGeom, accentMat)

    const beadTransforms: InstanceTransform[] = []
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12
      beadTransforms.push({
        position: [Math.sin(a) * 0.205, Math.cos(a) * 0.205, zFace + side * 0.014],
      })
    }
    const beadGeom = new THREE.CylinderGeometry(0.007, 0.007, 0.014, 8)
    beadGeom.rotateX(Math.PI / 2)
    addInstancedSpokes(beadGeom, beadTransforms, alloyMat, 'Rugged Beadlock Rim Hardware')
  }

  addSidewallAndTreadDetails(group, style, zFace, side, alloyMat)
  addLugAndValveHardware(group, zFace, side, alloyMat, accentMat, lugCount)
  return group
}

/**
 * Rebuilds the 4 wheel spoke assemblies on an existing VehicleRig and disposes old geometries.
 */
export function swapRigWheelStyle(rig: VehicleRig, style: WheelSpokeStyle): boolean {
  if (rig.wheelSpokeStyle === style) return false

  const alloyMat = rig.specHooks.alloyMat
  const accentMat = rig.specHooks.wheelAccentMat
  const wheelBinding = rig.parts.tyres_hubs
  const removedMeshes = new Set<THREE.Object3D>()
  const disposedGeoms = new Set<THREE.BufferGeometry>()
  const disposedMats = new Set<THREE.Material>()

  for (let i = 0; i < rig.wheelSpinGroups.length; i++) {
    const spinGroup = rig.wheelSpinGroups[i]
    const side = i % 2 === 0 ? 1 : -1

    const oldSpokes = spinGroup.children.filter((c) => c.userData.isSpokesGroup === true)
    for (const oldGrp of oldSpokes) {
      oldGrp.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose()
        }
        if (obj instanceof THREE.Mesh) {
          disposedGeoms.add(obj.geometry)
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (const m of mats) {
            if (m !== alloyMat && m !== accentMat) {
              disposedMats.add(m)
            }
          }
          removedMeshes.add(obj)
        }
      })
      spinGroup.remove(oldGrp)
    }

    const newSpokes = buildWheelSpokesForStyle(style, alloyMat, accentMat, side)
    const expVec = new THREE.Vector3(0, 0, side * 0.14)
    newSpokes.userData.assembledPosition = new THREE.Vector3(0, 0, 0)
    newSpokes.userData.explodedPosition = expVec.clone()
    spinGroup.add(newSpokes)
    if (wheelBinding) {
      for (const entry of wheelBinding.movableEntries) {
        if (oldSpokes.includes(entry.obj)) {
          entry.obj = newSpokes
        }
      }
      newSpokes.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true
          obj.receiveShadow = true
          wheelBinding.pickMeshes.push(obj)
        }
      })
    }
  }

  for (const geom of disposedGeoms) {
    geom.dispose()
  }
  for (const mat of disposedMats) {
    mat.dispose()
  }

  if (wheelBinding && removedMeshes.size > 0) {
    wheelBinding.pickMeshes = wheelBinding.pickMeshes.filter((m) => !removedMeshes.has(m))
  }

  rig.wheelSpokeStyle = style
  return true
}
