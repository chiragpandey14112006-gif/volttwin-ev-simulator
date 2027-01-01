import * as THREE from 'three'
import {
  addWireframeOverlay,
  appendSubLocalExplode,
  createInstancedGeometryMesh,
  createInstancedHexFasteners,
  createPartBinding,
  registerPartGroup,
  tagSubAssembly,
  type InstanceTransform,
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

type SubPartMeta = Omit<Parameters<typeof tagSubAssembly>[1], 'subComponentName'> & {
  subPartId: string
  subPartName: string
}

function tagSubPart(rootObj: THREE.Object3D, meta: SubPartMeta): void {
  tagSubAssembly(rootObj, {
    partId: meta.partId,
    partName: meta.partName,
    category: meta.category,
    subsystem: meta.subsystem,
    subComponentName: meta.subPartName,
    explodeVector: meta.explodeVector,
  })
  const assign = (target: THREE.Object3D) => {
    target.userData.subPartId = meta.subPartId
    target.userData.subPartName = meta.subPartName
    target.userData.explodeVector = meta.explodeVector.clone()
  }
  assign(rootObj)
  rootObj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      assign(child)
    }
  })
}

function addCrossDrilledAndVentedDetail(
  rotorGroup: THREE.Group,
  drillMat: THREE.Material,
  vaneMat: THREE.Material,
  side: number,
): void {
  // Cross-drilled friction face cooling holes
  const holeGeom = new THREE.CylinderGeometry(0.0045, 0.0045, 0.026, 8)
  holeGeom.rotateX(Math.PI / 2)
  const radii = [0.108, 0.128, 0.148]
  const arcCount = 12
  const holeInst = new THREE.InstancedMesh(holeGeom, drillMat, arcCount * radii.length)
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
      holeInst.setMatrixAt(idx++, dummy.matrix)
    }
  }
  holeInst.instanceMatrix.needsUpdate = true
  holeInst.computeBoundingSphere()
  holeInst.userData.skipPick = true
  rotorGroup.add(holeInst)

  // 24 internal radial cooling vanes between rotor friction cheeks
  const vaneGeom = new THREE.BoxGeometry(0.058, 0.006, 0.009)
  const vaneTransforms: InstanceTransform[] = []
  for (let v = 0; v < 24; v++) {
    const ang = (v / 24) * Math.PI * 2
    vaneTransforms.push({
      position: [Math.cos(ang) * 0.132, Math.sin(ang) * 0.132, 0],
      rotation: [0, 0, ang + 0.18],
    })
  }
  const vanesInst = createInstancedGeometryMesh(vaneGeom, vaneMat, vaneTransforms)
  vanesInst.userData.skipPick = true
  rotorGroup.add(vanesInst)
}

export function buildBrakesAndWheelsAssembly(root: THREE.Group): BrakesAndWheelsBuildResult {
  const brakeRotorMat = makePartMat(0x64748b, 0.91, 0.22, 0xef4444, 1.55)
  brakeRotorMat.userData.thermalRole = 'brake_rotor'
  const brakeHatMat = makePartMat(0x28313e, 0.82, 0.34, 0x000000, 1.3)
  const brakeCaliperMat = makePartMat(0x334155, 0.62, 0.34, 0xf59e0b, 1.3)
  brakeCaliperMat.userData.thermalRole = 'brake_caliper'
  const knuckleMat = makePartMat(0x7c8798, 0.88, 0.26, 0x000000, 1.4)
  const padFrictionMat = makePartMat(0x2b1d17, 0.15, 0.78)
  padFrictionMat.userData.thermalRole = 'brake_rotor'
  const drillDarkMat = makePartMat(0x0b0e14, 0.25, 0.7)
  const hardwareSteelMat = makePartMat(0xa8b5c7, 0.94, 0.2, 0x000000, 1.55)
  const brassBleederMat = makePartMat(0xd48c28, 0.88, 0.24)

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
    hardwareSteelMat,
    brassBleederMat,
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

  // Ventilated Rotor Cheeks + Anodized Hat + Fixed Caliper + Knuckle + Hub Bearing Geometries
  const rotorOuterGeom = new THREE.CylinderGeometry(0.166, 0.166, 0.008, 28)
  rotorOuterGeom.rotateX(Math.PI / 2)
  const rotorHatGeom = new THREE.CylinderGeometry(0.084, 0.09, 0.032, 20)
  rotorHatGeom.rotateX(Math.PI / 2)
  const hubFlangeGeom = new THREE.CylinderGeometry(0.072, 0.072, 0.016, 20)
  hubFlangeGeom.rotateX(Math.PI / 2)
  const hubSpigotGeom = new THREE.CylinderGeometry(0.032, 0.034, 0.042, 18)
  hubSpigotGeom.rotateX(Math.PI / 2)
  const lugStudGeom = new THREE.CylinderGeometry(0.006, 0.006, 0.036, 10)
  lugStudGeom.rotateX(Math.PI / 2)

  const caliperBodyGeom = new THREE.BoxGeometry(0.092, 0.128, 0.068)
  const pistonBossGeom = new THREE.CylinderGeometry(0.014, 0.014, 0.012, 12)
  pistonBossGeom.rotateX(Math.PI / 2)
  const brakePadGeom = new THREE.BoxGeometry(0.062, 0.082, 0.012)
  const padShimGeom = new THREE.BoxGeometry(0.06, 0.08, 0.004)
  const bleederGeom = new THREE.CylinderGeometry(0.0045, 0.006, 0.018, 8)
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
    const cornerKey = `${isFront ? 'fl' : 'rl'}_${spec.side > 0 ? 'rh' : 'lh'}`

    // =========================================================================
    // 1. KNUCKLE UPRIGHT, HUB BEARING & 5 LUG STUDS, VENTED ROTOR, FIXED CALIPER
    // =========================================================================
    const cornerBrake = new THREE.Group()
    cornerBrake.position.set(spec.x, WHEEL_RADIUS_M, spec.z - spec.side * 0.055)

    // 1A. Wheel Knuckle / Upright (Stationary suspension & caliper carrier)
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

    // 1B. Hub Bearing Flange & 5 Lug Studs (Spinning with rotor & wheel)
    const hubFlangeSpinSub = new THREE.Group()
    hubFlangeSpinSub.userData.spinAxis = 'z'
    hubFlangeSpinSub.userData.spinRatio = 1.0
    hubFlangeSpinSub.userData.spinSource = 'wheel'
    const hubFlange = new THREE.Mesh(hubFlangeGeom, hardwareSteelMat)
    hubFlange.position.z = -spec.side * 0.008
    hubFlangeSpinSub.add(hubFlange)

    const hubSpigot = new THREE.Mesh(hubSpigotGeom, hardwareSteelMat)
    hubSpigot.position.z = spec.side * 0.018
    hubFlangeSpinSub.add(hubSpigot)

    const studTransforms: InstanceTransform[] = []
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2
      studTransforms.push({
        position: [Math.cos(ang) * 0.056, Math.sin(ang) * 0.056, spec.side * 0.012],
      })
    }
    const lugStudsInst = createInstancedGeometryMesh(lugStudGeom, hardwareSteelMat, studTransforms)
    lugStudsInst.userData.skipPick = true
    hubFlangeSpinSub.add(lugStudsInst)
    cornerBrake.add(hubFlangeSpinSub)
    rotorSpinBindings.push({ obj: hubFlangeSpinSub, ratio: 1.0, spinDir: 1, spinSource: 'wheel' })

    // 1C. Cross-Drilled & Radially Vented Cast-Iron Brake Rotor with Mounting Hat
    const rotorSpinSub = new THREE.Group()
    rotorSpinSub.userData.spinAxis = 'z'
    rotorSpinSub.userData.spinRatio = 1.0
    rotorSpinSub.userData.spinSource = 'wheel'
    const cheekFront = new THREE.Mesh(rotorOuterGeom, brakeRotorMat)
    cheekFront.position.z = 0.009
    rotorSpinSub.add(cheekFront)
    const cheekBack = new THREE.Mesh(rotorOuterGeom, brakeRotorMat)
    cheekBack.position.z = -0.009
    rotorSpinSub.add(cheekBack)
    addWireframeOverlay(cheekFront, rotorOuterGeom, 0x64748b, 0.4, 24)

    const hat = new THREE.Mesh(rotorHatGeom, brakeHatMat)
    hat.position.z = spec.side * 0.006
    rotorSpinSub.add(hat)

    addCrossDrilledAndVentedDetail(rotorSpinSub, drillDarkMat, brakeRotorMat, spec.side)
    cornerBrake.add(rotorSpinSub)
    rotorSpinBindings.push({ obj: rotorSpinSub, ratio: 1.0, spinDir: 1, spinSource: 'wheel' })

    // 1D. Multi-Piston Fixed Brake Caliper + Brake Pads + Bridge Bolts + Bleed Nipples
    const caliperSub = new THREE.Group()
    caliperSub.position.set(isFront ? 0.112 : -0.108, 0.082, spec.side * 0.005)
    caliperSub.rotation.z = isFront ? -0.62 : 0.62
    const calBody = new THREE.Mesh(caliperBodyGeom, brakeCaliperMat)
    caliperSub.add(calBody)
    addWireframeOverlay(calBody, caliperBodyGeom, 0x94a3b8, 0.62, 20)

    // Twin inner/outer NAO brake pads + backing shims flanking the rotor
    for (const pSide of [-1, 1] as const) {
      const pad = new THREE.Mesh(brakePadGeom, padFrictionMat)
      pad.position.set(-0.012, -0.01, pSide * 0.021)
      caliperSub.add(pad)

      const shim = new THREE.Mesh(padShimGeom, hardwareSteelMat)
      shim.position.set(-0.012, -0.01, pSide * 0.029)
      caliperSub.add(shim)

      for (const py of [-0.034, 0.0, 0.034]) {
        const boss = new THREE.Mesh(pistonBossGeom, brakeCaliperMat)
        boss.position.set(0.012, py, pSide * 0.038)
        caliperSub.add(boss)
      }
    }

    // 4 recessed caliper bridge bolts + dual brass bleed nipples
    const bridgeBoltPos: Array<[number, number, number]> = [
      [0.025, 0.044, -0.02],
      [0.025, 0.044, 0.02],
      [0.025, -0.044, -0.02],
      [0.025, -0.044, 0.02],
    ]
    const bridgeBolts = createInstancedHexFasteners(bridgeBoltPos, hardwareSteelMat, 0.0055, 0.024)
    bridgeBolts.userData.skipPick = true
    caliperSub.add(bridgeBolts)

    for (const bz of [-0.022, 0.022]) {
      const bleeder = new THREE.Mesh(bleederGeom, brassBleederMat)
      bleeder.position.set(-0.008, 0.072, bz)
      caliperSub.add(bleeder)
    }
    cornerBrake.add(caliperSub)

    tagSubPart(knuckleSubGroup, {
      partId: 'brake_system',
      partName: 'Regen + Hydraulic Brakes',
      category: 'chassis_brakes',
      subsystem: BRAKES_WHEELS_SUBSYSTEM,
      subPartId: `${cornerKey}_wheel_knuckle`,
      subPartName: isFront ? 'Front Steering Knuckle / Upright' : 'Rear Hub Carrier Upright',
      explodeVector: new THREE.Vector3(0, 0, -spec.side * 0.11),
    })
    tagSubPart(hubFlangeSpinSub, {
      partId: 'brake_system',
      partName: 'Regen + Hydraulic Brakes',
      category: 'chassis_brakes',
      subsystem: BRAKES_WHEELS_SUBSYSTEM,
      subPartId: `${cornerKey}_hub_bearing_studs`,
      subPartName: 'Hub Bearing Flange & 5 Lug Studs',
      explodeVector: new THREE.Vector3(0, 0, -spec.side * 0.04),
    })
    tagSubPart(rotorSpinSub, {
      partId: 'brake_system',
      partName: 'Regen + Hydraulic Brakes',
      category: 'chassis_brakes',
      subsystem: BRAKES_WHEELS_SUBSYSTEM,
      subPartId: `${cornerKey}_vented_brake_rotor`,
      subPartName: 'Cross-Drilled Vented Rotor & Mounting Hat',
      explodeVector: new THREE.Vector3(0, 0, spec.side * 0.04),
    })
    tagSubPart(caliperSub, {
      partId: 'brake_system',
      partName: 'Regen + Hydraulic Brakes',
      category: 'chassis_brakes',
      subsystem: BRAKES_WHEELS_SUBSYSTEM,
      subPartId: `${cornerKey}_fixed_caliper`,
      subPartName: 'Multi-Piston Fixed Caliper, Pads & Bleeders',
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
      'Cross-Drilled Rotor, Caliper & Knuckle',
    )
    appendSubLocalExplode(brakeBinding, knuckleSubGroup, new THREE.Vector3(0, 0, -spec.side * 0.11))
    appendSubLocalExplode(brakeBinding, hubFlangeSpinSub, new THREE.Vector3(0, 0, -spec.side * 0.04))
    appendSubLocalExplode(brakeBinding, rotorSpinSub, new THREE.Vector3(0, 0, spec.side * 0.04))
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

    const barrelGroup = new THREE.Group()
    const rimMesh = new THREE.Mesh(rimGeom, alloyMat)
    barrelGroup.add(rimMesh)
    const innerStep = new THREE.Mesh(rimInnerStepGeom, wheelAccentMat)
    innerStep.position.z = spec.side * 0.056
    barrelGroup.add(innerStep)
    const hubMesh = new THREE.Mesh(hubGeom, alloyMat)
    hubMesh.position.z = spec.side * 0.03
    barrelGroup.add(hubMesh)
    spinGroup.add(barrelGroup)

    const spokesGroup = buildWheelSpokesForStyle('aero_turbine_5', alloyMat, wheelAccentMat, spec.side)
    spinGroup.add(spokesGroup)
    addWireframeOverlay(spinGroup, tireGeom, 0x334155, 0.36, 28)

    tagSubPart(tireMesh, {
      partId: 'tyres_hubs',
      partName: 'Tyres & Wheel Hubs',
      category: 'chassis_brakes',
      subsystem: BRAKES_WHEELS_SUBSYSTEM,
      subPartId: `${cornerKey}_ev_tire`,
      subPartName: 'EV Low-RR Radial Tire',
      explodeVector: new THREE.Vector3(0, 0, spec.side * 0.36),
    })
    tagSubPart(barrelGroup, {
      partId: 'tyres_hubs',
      partName: 'Tyres & Wheel Hubs',
      category: 'chassis_brakes',
      subsystem: BRAKES_WHEELS_SUBSYSTEM,
      subPartId: `${cornerKey}_alloy_barrel`,
      subPartName: 'Stepped Alloy Wheel Barrel & Hub',
      explodeVector: new THREE.Vector3(0, 0, spec.side * 0.42),
    })
    tagSubPart(spokesGroup, {
      partId: 'tyres_hubs',
      partName: 'Tyres & Wheel Hubs',
      category: 'chassis_brakes',
      subsystem: BRAKES_WHEELS_SUBSYSTEM,
      subPartId: `${cornerKey}_wheel_spokes`,
      subPartName: 'OEM Spoke Face, Center Cap & 5 Lug Nuts',
      explodeVector: new THREE.Vector3(0, 0, spec.side * 0.5),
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
    appendSubLocalExplode(wheelBinding, barrelGroup, new THREE.Vector3(0, 0, spec.side * 0.06))
    appendSubLocalExplode(wheelBinding, spokesGroup, new THREE.Vector3(0, 0, spec.side * 0.14))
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
