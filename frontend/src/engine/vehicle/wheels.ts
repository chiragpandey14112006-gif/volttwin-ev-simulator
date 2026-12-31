import * as THREE from 'three'
import type { WheelSpokeStyle } from '../../types/telemetry'
import { tagMeshPart } from './geometryUtils'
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

function addLugNutCluster(
  group: THREE.Group,
  zFace: number,
  side: number,
  lugMat: THREE.Material,
  capMat: THREE.Material,
  radiusPCD = 0.044,
): void {
  const lugGeom = new THREE.CylinderGeometry(0.007, 0.0085, 0.014, 6)
  lugGeom.rotateX(Math.PI / 2)
  const nutsInst = new THREE.InstancedMesh(lugGeom, lugMat, 5)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5
    dummy.position.set(Math.cos(a) * radiusPCD, Math.sin(a) * radiusPCD, zFace + side * 0.006)
    dummy.rotation.set(0, 0, a)
    dummy.updateMatrix()
    nutsInst.setMatrixAt(i, dummy.matrix)
  }
  nutsInst.instanceMatrix.needsUpdate = true
  nutsInst.computeBoundingSphere()
  nutsInst.userData.skipPick = true
  tagMeshPart(
    nutsInst,
    'tyres_hubs',
    'Tyres & Wheel Hubs',
    'chassis_brakes',
    undefined,
    CHASSIS_SUBSYSTEM,
    '5-Lug Alloy Wheel Hardware',
    new THREE.Vector3(0, 0, side * 0.36),
  )
  group.add(nutsInst)

  const centerCapGeom = new THREE.CylinderGeometry(0.026, 0.028, 0.016, 18)
  centerCapGeom.rotateX(Math.PI / 2)
  const cap = new THREE.Mesh(centerCapGeom, capMat)
  cap.position.set(0, 0, zFace + side * 0.006)
  cap.userData.skipPick = true
  tagMeshPart(
    cap,
    'tyres_hubs',
    'Tyres & Wheel Hubs',
    'chassis_brakes',
    undefined,
    CHASSIS_SUBSYSTEM,
    'Machined Center Bore Cap',
    new THREE.Vector3(0, 0, side * 0.36),
  )
  group.add(cap)
}

/**
 * Generates distinct 3D alloy wheel spoke geometry matching the active wheel package
 * (Aero Turbine, 5-Twin Spoke, Multi-Mesh, Urban Spiral, Steel Aero, Beadlock 6-Spoke) + 5 lug nuts.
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

  const addSpokeMesh = (geom: THREE.BufferGeometry, mat: THREE.Material = alloyMat) => {
    const mesh = new THREE.Mesh(geom, mat)
    mesh.userData.skipPick = true
    tagMeshPart(
      mesh,
      'tyres_hubs',
      'Tyres & Wheel Hubs',
      'chassis_brakes',
      undefined,
      CHASSIS_SUBSYSTEM,
      'Sculpted Alloy Wheel Spokes',
      new THREE.Vector3(0, 0, side * 0.36),
    )
    group.add(mesh)
    return mesh
  }

  if (style === 'aero_turbine_5') {
    const bladeShape = createBladeShape(0.052, 0.205, 0.014, 0.032, 0.25)
    const bladeGeom = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 1,
    })
    bladeGeom.translate(0, 0, zFace - 0.009)
    const insertShape = createBladeShape(0.068, 0.194, 0.01, 0.022, -0.06)
    const insertGeom = new THREE.ExtrudeGeometry(insertShape, { depth: 0.01, bevelEnabled: false })
    insertGeom.translate(0, 0, zFace - 0.005)
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5
      const blade = addSpokeMesh(bladeGeom.clone())
      blade.rotation.z = a
      const aeroVane = addSpokeMesh(insertGeom.clone(), accentMat)
      aeroVane.rotation.z = a + 0.31
    }
    bladeGeom.dispose()
    insertGeom.dispose()
    const lipGeom = new THREE.TorusGeometry(0.198, 0.009, 8, 28)
    lipGeom.translate(0, 0, zFace)
    addSpokeMesh(lipGeom, accentMat)
  } else if (style === 'twin_blade_sport') {
    // 5-Twin Spoke: 5 V-split Y-paired diamond-cut alloy spokes
    const spokeShape = createBladeShape(0.048, 0.202, 0.01, 0.007, 0.0)
    const strutGeom = new THREE.ExtrudeGeometry(spokeShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.002,
      bevelSegments: 1,
    })
    strutGeom.translate(0, 0, zFace - 0.009)
    for (let s = 0; s < 5; s++) {
      const baseAngle = (s * Math.PI * 2) / 5
      for (const offset of [-0.15, 0.15]) {
        const spoke = addSpokeMesh(strutGeom.clone())
        spoke.rotation.z = baseAngle + offset
      }
    }
    strutGeom.dispose()
    const outerRing = new THREE.TorusGeometry(0.202, 0.008, 8, 30)
    outerRing.translate(0, 0, zFace)
    addSpokeMesh(outerRing)
  } else if (style === 'urban_spiral_4') {
    const spiralShape = createBladeShape(0.048, 0.204, 0.022, 0.046, 0.34)
    const spiralGeom = new THREE.ExtrudeGeometry(spiralShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 1,
    })
    spiralGeom.translate(0, 0, zFace - 0.008)
    for (let i = 0; i < 4; i++) {
      const m = addSpokeMesh(spiralGeom.clone())
      m.rotation.z = (i * Math.PI * 2) / 4
    }
    spiralGeom.dispose()
    const accentCap = new THREE.CylinderGeometry(0.062, 0.068, 0.024, 16)
    accentCap.rotateX(Math.PI / 2)
    accentCap.translate(0, 0, zFace - side * 0.002)
    addSpokeMesh(accentCap, accentMat)
  } else if (style === 'flush_aero_disc') {
    // Multi-Mesh + Aero Bezel: 7 Y-mesh cross spokes framed by recessed aerodynamic barrel collar
    const meshStrutGeom = new THREE.BoxGeometry(0.01, 0.156, 0.016)
    for (let i = 0; i < 7; i++) {
      const baseAngle = (i * Math.PI * 2) / 7
      for (const splay of [-0.14, 0.14]) {
        const spoke = addSpokeMesh(meshStrutGeom.clone())
        const angle = baseAngle + splay
        spoke.position.set(Math.sin(angle) * 0.126, Math.cos(angle) * 0.126, zFace)
        spoke.rotation.z = -angle * 0.92
      }
    }
    meshStrutGeom.dispose()
    const innerWebRing = new THREE.TorusGeometry(0.092, 0.007, 8, 28)
    innerWebRing.translate(0, 0, zFace + side * 0.003)
    addSpokeMesh(innerWebRing, accentMat)
    const aeroRimLip = new THREE.TorusGeometry(0.201, 0.01, 8, 30)
    aeroRimLip.translate(0, 0, zFace + side * 0.002)
    addSpokeMesh(aeroRimLip, alloyMat)
  } else if (style === 'compact_steel_cap') {
    const starShape = createBladeShape(0.042, 0.195, 0.028, 0.018, 0.0)
    const starGeom = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.016,
      bevelEnabled: false,
    })
    starGeom.translate(0, 0, zFace - 0.008)
    for (let i = 0; i < 5; i++) {
      const m = addSpokeMesh(starGeom.clone())
      m.rotation.z = (i * Math.PI * 2) / 5
    }
    starGeom.dispose()
    const domeGeom = new THREE.CylinderGeometry(0.072, 0.082, 0.018, 18)
    domeGeom.rotateX(Math.PI / 2)
    domeGeom.translate(0, 0, zFace - side * 0.003)
    addSpokeMesh(domeGeom, accentMat)
  } else {
    // rugged_6spoke: 6 heavy off-road spokes + beadlock ring + perimeter bolts
    const heavyGeom = new THREE.BoxGeometry(0.032, 0.165, 0.022)
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI * 2) / 6
      const spoke = addSpokeMesh(heavyGeom.clone())
      spoke.position.set(Math.sin(angle) * 0.12, Math.cos(angle) * 0.12, zFace)
      spoke.rotation.z = -angle
    }
    heavyGeom.dispose()
    const beadlockGeom = new THREE.TorusGeometry(0.205, 0.014, 10, 24)
    beadlockGeom.translate(0, 0, zFace + side * 0.006)
    addSpokeMesh(beadlockGeom, accentMat)
    const beadPins: Array<[number, number, number]> = []
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12
      beadPins.push([Math.sin(a) * 0.205, Math.cos(a) * 0.205, zFace + side * 0.013])
    }
    const beadGeom = new THREE.CylinderGeometry(0.007, 0.007, 0.014, 8)
    beadGeom.rotateX(Math.PI / 2)
    const beadInst = new THREE.InstancedMesh(beadGeom, alloyMat, 12)
    const d = new THREE.Object3D()
    beadPins.forEach(([x, y, z], idx) => {
      d.position.set(x, y, z)
      d.updateMatrix()
      beadInst.setMatrixAt(idx, d.matrix)
    })
    beadInst.instanceMatrix.needsUpdate = true
    beadInst.computeBoundingSphere()
    beadInst.userData.skipPick = true
    tagMeshPart(
      beadInst,
      'tyres_hubs',
      'Tyres & Wheel Hubs',
      'chassis_brakes',
      undefined,
      CHASSIS_SUBSYSTEM,
      'Rugged Beadlock Rim Hardware',
      new THREE.Vector3(0, 0, side * 0.36),
    )
    group.add(beadInst)
  }

  addLugNutCluster(group, zFace, side, alloyMat, accentMat)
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
          obj.geometry.dispose()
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
          wheelBinding.pickMeshes.push(obj)
        }
      })
    }
  }

  if (wheelBinding && removedMeshes.size > 0) {
    wheelBinding.pickMeshes = wheelBinding.pickMeshes.filter((m) => !removedMeshes.has(m))
  }

  rig.wheelSpokeStyle = style
  return true
}
