import * as THREE from 'three'
import type { WheelSpokeStyle } from '../../types/telemetry'
import { tagMeshPart } from './geometryUtils'
import type { VehicleRig } from './types'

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
 * Generates distinct 3D alloy wheel spoke geometry matching the active wheel package.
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
    tagMeshPart(mesh, 'tyres_hubs', 'Tyres & Wheel Hubs', 'chassis_brakes')
    group.add(mesh)
    return mesh
  }

  if (style === 'aero_turbine_5') {
    const bladeShape = createBladeShape(0.052, 0.205, 0.014, 0.028, 0.22)
    const bladeGeom = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 1,
    })
    bladeGeom.translate(0, 0, zFace - 0.009)
    for (let i = 0; i < 5; i++) {
      const m = addSpokeMesh(bladeGeom.clone())
      m.rotation.z = (i * Math.PI * 2) / 5
    }
    bladeGeom.dispose()
    const lipGeom = new THREE.TorusGeometry(0.198, 0.008, 8, 24)
    lipGeom.translate(0, 0, zFace)
    addSpokeMesh(lipGeom, accentMat)
  } else if (style === 'twin_blade_sport') {
    const strutGeom = new THREE.BoxGeometry(0.015, 0.162, 0.018)
    for (let s = 0; s < 5; s++) {
      const baseAngle = (s * Math.PI * 2) / 5
      for (const offset of [-0.145, 0.145]) {
        const spoke = addSpokeMesh(strutGeom.clone())
        const angle = baseAngle + offset
        spoke.position.set(Math.sin(angle) * 0.125, Math.cos(angle) * 0.125, zFace)
        spoke.rotation.z = -angle
      }
    }
    strutGeom.dispose()
    const outerRing = new THREE.TorusGeometry(0.202, 0.007, 8, 28)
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
    const accentCap = new THREE.CylinderGeometry(0.062, 0.068, 0.026, 16)
    accentCap.rotateX(Math.PI / 2)
    accentCap.translate(0, 0, zFace)
    addSpokeMesh(accentCap, accentMat)
  } else if (style === 'flush_aero_disc') {
    const discGeom = new THREE.CylinderGeometry(0.206, 0.212, 0.016, 28)
    discGeom.rotateX(Math.PI / 2)
    discGeom.translate(0, 0, zFace)
    addSpokeMesh(discGeom, alloyMat)
    const slotGeom = new THREE.BoxGeometry(0.018, 0.065, 0.022)
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI * 2) / 8
      const slot = addSpokeMesh(slotGeom.clone(), accentMat)
      slot.position.set(Math.sin(angle) * 0.145, Math.cos(angle) * 0.145, zFace + side * 0.004)
      slot.rotation.z = -angle
    }
    slotGeom.dispose()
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
    const domeGeom = new THREE.CylinderGeometry(0.078, 0.088, 0.024, 18)
    domeGeom.rotateX(Math.PI / 2)
    domeGeom.translate(0, 0, zFace + side * 0.004)
    addSpokeMesh(domeGeom, accentMat)
  } else {
    // rugged_6spoke: 6 heavy off-road spokes + beadlock ring + 12 perimeter bolts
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
    const lugGeom = new THREE.CylinderGeometry(0.008, 0.008, 0.018, 8)
    lugGeom.rotateX(Math.PI / 2)
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12
      const lug = addSpokeMesh(lugGeom.clone(), alloyMat)
      lug.position.set(Math.sin(a) * 0.205, Math.cos(a) * 0.205, zFace + side * 0.012)
    }
    lugGeom.dispose()
  }

  return group
}

/**
 * Rebuilds the 4 wheel spoke assemblies on an existing VehicleRig and disposes old geometries.
 */
export function swapRigWheelStyle(rig: VehicleRig, style: WheelSpokeStyle): boolean {
  if (rig.wheelSpokeStyle === style) return false

  const alloyMat = rig.specHooks.alloyMat
  const accentMat = rig.specHooks.brakeCaliperMat

  for (let i = 0; i < rig.wheelSpinGroups.length; i++) {
    const spinGroup = rig.wheelSpinGroups[i]
    const side = i % 2 === 0 ? 1 : -1

    const oldSpokes = spinGroup.children.filter((c) => c.userData.isSpokesGroup === true)
    for (const oldGrp of oldSpokes) {
      oldGrp.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose()
        }
      })
      spinGroup.remove(oldGrp)
    }

    const newSpokes = buildWheelSpokesForStyle(style, alloyMat, accentMat, side)
    spinGroup.add(newSpokes)
  }

  rig.wheelSpokeStyle = style
  return true
}
