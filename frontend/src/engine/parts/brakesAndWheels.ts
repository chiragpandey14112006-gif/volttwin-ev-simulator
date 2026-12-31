import * as THREE from 'three'
import {
  addWireframeOverlay,
  appendSubLocalExplode,
  createPartBinding,
  registerPartGroup,
  tagSubAssembly,
} from '../vehicle/geometryUtils'
import { makePartMat } from '../vehicle/materials'
import {
  BASE_AXLE_HALF_X,
  BASE_TRACK_HALF_Z,
  type EduSpinBinding,
  type PartVisualBinding,
  WHEEL_RADIUS_M,
} from '../vehicle/types'
import { buildWheelSpokesForStyle } from '../vehicle/wheels'

export interface BrakesAndWheelsBuildResult {
  brakeBinding: PartVisualBinding
  wheelBinding: PartVisualBinding
  brakeRotorMat: THREE.MeshStandardMaterial
  brakeCaliperMat: THREE.MeshStandardMaterial
  tireMat: THREE.MeshStandardMaterial
  alloyMat: THREE.MeshStandardMaterial
  wheelAccentMat: THREE.MeshStandardMaterial
  wheelSpinGroups: THREE.Group[]
  rotorSpinBindings: EduSpinBinding[]
}

const BRAKES_WHEELS_SUBSYSTEM = 'Chassis/Suspension/Brakes'

function addCrossDrilledHoles(
  rotorGroup: THREE.Group,
  mat: THREE.Material,
  side: number,
): void {
  const holeGeom = new THREE.CylinderGeometry(0.0045, 0.0045, 0.027, 8)
  holeGeom.rotateX(Math.PI / 2)
  const radii = [0.108, 0.128, 0.148]
  const arcCount = 12
  const inst = new THREE.InstancedMesh(holeGeom, mat, arcCount * radii.length)
  const dummy = new THREE.Object3D()
  let idx = 0
  for (let a = 0; a < arcCount; a++) {
    const baseAngle = (a / arcCount) * Math.PI * 2
    for (let rIdx = 0; rIdx < radii.length; rIdx++) {
      const ang = baseAngle + rIdx * 0.14 * side
      const r = radii[rIdx]
      dummy.position.set(Math.cos(ang) * r, Math.sin(ang) * r, 0)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      inst.setMatrixAt(idx++, dummy.matrix)
    }
  }
  inst.instanceMatrix.needsUpdate = true
  inst.computeBoundingSphere()
  inst.userData.skipPick = true
  rotorGroup.add(inst)
}

export function buildBrakesAndWheelsAssembly(root: THREE.Group): BrakesAndWheelsBuildResult {
  // Isolated materials for Brakes vs Wheels so hover, glow, and health states remain independent
  const brakeRotorMat = makePartMat(0x64748b, 0.91, 0.22, 0xef4444, 1.55)
  brakeRotorMat.userData.thermalRole = 'brake_rotor'
  const brakeHatMat = makePartMat(0x28313e, 0.82, 0.34, 0x000000, 1.3)
  const brakeCaliperMat = makePartMat(0x334155, 0.62, 0.34, 0xf59e0b, 1.3)
  brakeCaliperMat.userData.thermalRole = 'brake_caliper'
  const knuckleMat = makePartMat(0x7c8798, 0.88, 0.26, 0x000000, 1.4)
  const padFrictionMat = makePartMat(0x2b1d17, 0.15, 0.78)
  padFrictionMat.userData.thermalRole = 'brake_rotor'
  const drillDarkMat = makePartMat(0x0b0e14, 0.25, 0.7)

  const tireMat = makePartMat(0x15181f, 0.04, 0.87, 0xf59e0b, 0.42)
  const alloyMat = makePartMat(0x7c8798, 0.92, 0.2, 0x38bdf8, 1.55)
  const wheelAccentMat = makePartMat(0x2e3746, 0.76, 0.28, 0x000000, 1.35)

  const brakeBinding = createPartBinding(
    'brake_system',
    'Regen + Hydraulic Brakes',
    'chassis_brakes',
    true,
    new THREE.Vector3(BASE_AXLE_HALF_X, WHEEL_RADIUS_M, BASE_TRACK_HALF_Z - 0.06),
  )
  brakeBinding.solidMaterials.push(
    brakeRotorMat,
    brakeHatMat,
    brakeCaliperMat,
    knuckleMat,
    padFrictionMat,
    drillDarkMat,
  )

  const wheelBinding = createPartBinding(
    'tyres_hubs',
    'Tyres & Wheel Hubs',
    'chassis_brakes',
    true,
    new THREE.Vector3(BASE_AXLE_HALF_X, WHEEL_RADIUS_M, BASE_TRACK_HALF_Z),
  )
  wheelBinding.solidMaterials.push(tireMat, alloyMat, wheelAccentMat)

  const wheelSpinGroups: THREE.Group[] = []
  const rotorSpinBindings: EduSpinBinding[] = []

  // Profiled Radial Tire + Stepped Alloy Rim + Deep Wheel Hub Barrel
  const tireProfile = [
    new THREE.Vector2(0.214, -0.106),
    new THREE.Vector2(0.242, -0.114),
    new THREE.Vector2(0.312, -0.11),
    new THREE.Vector2(0.345, -0.086),
    new THREE.Vector2(0.345, -0.036),
    new THREE.Vector2(0.341, -0.032),
    new THREE.Vector2(0.345, -0.026),
    new THREE.Vector2(0.345, 0.026),
    new THREE.Vector2(0.341, 0.032),
    new THREE.Vector2(0.345, 0.036),
    new THREE.Vector2(0.345, 0.086),
    new THREE.Vector2(0.312, 0.11),
    new THREE.Vector2(0.242, 0.114),
    new THREE.Vector2(0.214, 0.106),
    new THREE.Vector2(0.214, -0.106),
  ]
  const tireGeom = new THREE.LatheGeometry(tireProfile, 40)
  tireGeom.rotateX(Math.PI / 2)
  const rimGeom = new THREE.CylinderGeometry(0.215, 0.215, 0.18, 32, 1, true)
  rimGeom.rotateX(Math.PI / 2)
  const rimInnerStepGeom = new THREE.CylinderGeometry(0.188, 0.212, 0.036, 28, 1, true)
  rimInnerStepGeom.rotateX(Math.PI / 2)
  const hubGeom = new THREE.CylinderGeometry(0.056, 0.062, 0.125, 18)
  hubGeom.rotateX(Math.PI / 2)

  // Ventilated Rotor Cheeks + Anodized Hat + Caliper + Knuckle Geometries
  const rotorOuterGeom = new THREE.CylinderGeometry(0.166, 0.166, 0.008, 28)
  rotorOuterGeom.rotateX(Math.PI / 2)
  const rotorHatGeom = new THREE.CylinderGeometry(0.084, 0.09, 0.032, 20)
  rotorHatGeom.rotateX(Math.PI / 2)
  const caliperBodyGeom = new THREE.BoxGeometry(0.092, 0.125, 0.068)
  const pistonBossGeom = new THREE.CylinderGeometry(0.015, 0.015, 0.012, 12)
  pistonBossGeom.rotateX(Math.PI / 2)
  const brakePadGeom = new THREE.BoxGeometry(0.064, 0.082, 0.044)
  const knuckleUprightGeom = new THREE.BoxGeometry(0.082, 0.185, 0.044)
  const knuckleBearingGeom = new THREE.CylinderGeometry(0.054, 0.054, 0.048, 16)
  knuckleBearingGeom.rotateX(Math.PI / 2)

  const cornerSpecs: Array<{ x: number; z: number; signX: number; side: number }> = [
    { x: BASE_AXLE_HALF_X, z: BASE_TRACK_HALF_Z, signX: 1, side: 1 },
    { x: BASE_AXLE_HALF_X, z: -BASE_TRACK_HALF_Z, signX: 1, side: -1 },
    { x: -BASE_AXLE_HALF_X, z: BASE_TRACK_HALF_Z, signX: -1, side: 1 },
    { x: -BASE_AXLE_HALF_X, z: -BASE_TRACK_HALF_Z, signX: -1, side: -1 },
  ]

  for (const spec of cornerSpecs) {
    const isFront = spec.signX > 0

    // =========================================================================
    // 1. BRAKE DISC (SPINNING VENTILATED ROTOR) + CALIPER/PADS + HUB KNUCKLE
    // =========================================================================
    const cornerBrake = new THREE.Group()
    cornerBrake.position.set(spec.x, WHEEL_RADIUS_M, spec.z - spec.side * 0.055)

    // Stationary Steering/Hub Knuckle Upright (mounts lower/upper A-arm & steering arm)
    const knuckleSubGroup = new THREE.Group()
    const bearingHousing = new THREE.Mesh(knuckleBearingGeom, knuckleMat)
    bearingHousing.position.set(0, 0, -spec.side * 0.032)
    knuckleSubGroup.add(bearingHousing)

    const upright = new THREE.Mesh(knuckleUprightGeom, knuckleMat)
    upright.position.set(0, 0.005, -spec.side * 0.048)
    knuckleSubGroup.add(upright)
    addWireframeOverlay(upright, knuckleUprightGeom, 0x94a3b8, 0.45, 20)

    if (isFront) {
      const steerArm = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.024, 0.028), knuckleMat)
      steerArm.position.set(-0.062, -0.02, -spec.side * 0.046)
      knuckleSubGroup.add(steerArm)
    }
    cornerBrake.add(knuckleSubGroup)

    // Spinning Ventilated Cross-Drilled Brake Rotor + Anodized Hat
    const rotorSpinSub = new THREE.Group()
    rotorSpinSub.userData.spinAxis = 'z'
    rotorSpinSub.userData.spinRatio = 1.0
    rotorSpinSub.userData.spinSource = 'wheel'
    const cheekFront = new THREE.Mesh(rotorOuterGeom, brakeRotorMat)
    cheekFront.position.z = 0.008
    rotorSpinSub.add(cheekFront)
    const cheekBack = new THREE.Mesh(rotorOuterGeom, brakeRotorMat)
    cheekBack.position.z = -0.008
    rotorSpinSub.add(cheekBack)
    addWireframeOverlay(cheekFront, rotorOuterGeom, 0x64748b, 0.4, 24)

    const hat = new THREE.Mesh(rotorHatGeom, brakeHatMat)
    hat.position.z = spec.side * 0.006
    rotorSpinSub.add(hat)

    addCrossDrilledHoles(rotorSpinSub, drillDarkMat, spec.side)
    cornerBrake.add(rotorSpinSub)
    rotorSpinBindings.push({ obj: rotorSpinSub, ratio: 1.0, spinDir: 1, spinSource: 'wheel' })

    // Multi-Piston Painted Monobloc Brake Caliper + Internal Friction Pads
    const caliperSub = new THREE.Group()
    caliperSub.position.set(isFront ? 0.112 : -0.108, 0.082, spec.side * 0.005)
    caliperSub.rotation.z = isFront ? -0.62 : 0.62
    const calBody = new THREE.Mesh(caliperBodyGeom, brakeCaliperMat)
    caliperSub.add(calBody)
    addWireframeOverlay(calBody, caliperBodyGeom, 0x94a3b8, 0.62, 20)

    const pad = new THREE.Mesh(brakePadGeom, padFrictionMat)
    pad.position.set(-0.014, -0.01, 0)
    caliperSub.add(pad)

    for (const py of [-0.032, 0.0, 0.032]) {
      const boss = new THREE.Mesh(pistonBossGeom, brakeCaliperMat)
      boss.position.set(0.012, py, spec.side * 0.036)
      caliperSub.add(boss)
    }
    cornerBrake.add(caliperSub)

    tagSubAssembly(knuckleSubGroup, {
      partId: 'brake_system',
      partName: 'Regen + Hydraulic Brakes',
      category: 'chassis_brakes',
      subsystem: BRAKES_WHEELS_SUBSYSTEM,
      subComponentName: isFront ? 'Front Steering Knuckle Upright' : 'Rear Hub Carrier Knuckle',
      explodeVector: new THREE.Vector3(0, 0, -spec.side * 0.11),
    })
    tagSubAssembly(rotorSpinSub, {
      partId: 'brake_system',
      partName: 'Regen + Hydraulic Brakes',
      category: 'chassis_brakes',
      subsystem: BRAKES_WHEELS_SUBSYSTEM,
      subComponentName: 'Ventilated Cross-Drilled Brake Rotor',
      explodeVector: new THREE.Vector3(0, 0, spec.side * 0.03),
    })
    tagSubAssembly(caliperSub, {
      partId: 'brake_system',
      partName: 'Regen + Hydraulic Brakes',
      category: 'chassis_brakes',
      subsystem: BRAKES_WHEELS_SUBSYSTEM,
      subComponentName: 'Multi-Piston Painted Caliper & NAO Pads',
      explodeVector: new THREE.Vector3(0, 0.07, spec.side * 0.14),
    })

    root.add(cornerBrake)
    registerPartGroup(
      brakeBinding,
      cornerBrake,
      new THREE.Vector3(0, 0, spec.side * 0.18),
      'corner_wheel',
      spec.signX,
      spec.side,
      BRAKES_WHEELS_SUBSYSTEM,
      'Ventilated Cross-Drilled Rotor & Caliper',
    )
    appendSubLocalExplode(brakeBinding, knuckleSubGroup, new THREE.Vector3(0, 0, -spec.side * 0.11))
    appendSubLocalExplode(brakeBinding, rotorSpinSub, new THREE.Vector3(0, 0, spec.side * 0.03))
    appendSubLocalExplode(brakeBinding, caliperSub, new THREE.Vector3(0, 0.07, spec.side * 0.14))

    // =========================================================================
    // 2. PROFILED EV TIRE, ALLOY BARREL, LUG NUTS & SPOKE ASSEMBLY
    // =========================================================================
    const cornerWheelMount = new THREE.Group()
    cornerWheelMount.position.set(spec.x, WHEEL_RADIUS_M, spec.z)
    const spinGroup = new THREE.Group()
    spinGroup.userData.spinAxis = 'z'
    spinGroup.userData.spinRatio = 1.0
    spinGroup.userData.spinSource = 'wheel'
    const tireMesh = new THREE.Mesh(tireGeom, tireMat)
    spinGroup.add(tireMesh)
    const rimMesh = new THREE.Mesh(rimGeom, alloyMat)
    spinGroup.add(rimMesh)
    const innerStep = new THREE.Mesh(rimInnerStepGeom, wheelAccentMat)
    innerStep.position.z = spec.side * 0.056
    spinGroup.add(innerStep)
    const hubMesh = new THREE.Mesh(hubGeom, alloyMat)
    hubMesh.position.z = spec.side * 0.03
    spinGroup.add(hubMesh)

    const spokesGroup = buildWheelSpokesForStyle('aero_turbine_5', alloyMat, wheelAccentMat, spec.side)
    spinGroup.add(spokesGroup)
    addWireframeOverlay(spinGroup, tireGeom, 0x334155, 0.36, 28)

    tagSubAssembly(spinGroup, {
      partId: 'tyres_hubs',
      partName: 'Tyres & Wheel Hubs',
      category: 'chassis_brakes',
      subsystem: BRAKES_WHEELS_SUBSYSTEM,
      subComponentName: 'EV Low-RR Tire, Alloy Wheel & 5-Lug Hardware',
      explodeVector: new THREE.Vector3(0, 0, spec.side * 0.36),
    })

    cornerWheelMount.add(spinGroup)
    root.add(cornerWheelMount)
    wheelSpinGroups.push(spinGroup)
    registerPartGroup(
      wheelBinding,
      cornerWheelMount,
      new THREE.Vector3(0, 0, spec.side * 0.36),
      'corner_wheel',
      spec.signX,
      spec.side,
      BRAKES_WHEELS_SUBSYSTEM,
      'EV Low-RR Tire, Alloy Wheel & 5-Lug Hardware',
    )
    appendSubLocalExplode(wheelBinding, spokesGroup, new THREE.Vector3(0, 0, spec.side * 0.14))
    appendSubLocalExplode(wheelBinding, rimMesh, new THREE.Vector3(0, 0, spec.side * 0.06))
  }

  return {
    brakeBinding,
    wheelBinding,
    brakeRotorMat,
    brakeCaliperMat,
    tireMat,
    alloyMat,
    wheelAccentMat,
    wheelSpinGroups,
    rotorSpinBindings,
  }
}
