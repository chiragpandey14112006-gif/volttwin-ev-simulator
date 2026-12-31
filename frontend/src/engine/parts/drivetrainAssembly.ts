import * as THREE from 'three'
import {
  addWireframeOverlay,
  appendSubLocalExplode,
  createInstancedGeometryMesh,
  createInstancedHexFasteners,
  createPartBinding,
  createPleatedBootGeometry,
  registerPartGroup,
  tagSubAssembly,
  type InstanceTransform,
} from '../vehicle/geometryUtils'
import { makeGlazingPartMat, makePartMat } from '../vehicle/materials'
import {
  BASE_AXLE_HALF_X,
  type EduSpinBinding,
  type HalfShaftKinematics,
  type PartVisualBinding,
  type ProportionAnchorMode,
  WHEEL_RADIUS_M,
} from '../vehicle/types'

export interface DrivetrainAssemblyBuildResult {
  motorBinding: PartVisualBinding
  gearboxBinding: PartVisualBinding
  frontEduGroup: THREE.Group
  rearEduGroup: THREE.Group
  frontGearboxGroup: THREE.Group
  rearGearboxGroup: THREE.Group
  eduSpinBindings: EduSpinBinding[]
  halfShafts: HalfShaftKinematics[]
}

const EDU_SUBSYSTEM = 'Electric Drive Unit (EDU)'

function buildHelicalGearMesh(
  pitchRadius: number,
  width: number,
  teethCount: number,
  gearMat: THREE.Material,
  shaftHoleMat: THREE.Material,
): THREE.Group {
  const gearGroup = new THREE.Group()

  const blankGeom = new THREE.CylinderGeometry(pitchRadius, pitchRadius, width, 24)
  blankGeom.rotateX(Math.PI / 2)
  gearGroup.add(new THREE.Mesh(blankGeom, gearMat))
  addWireframeOverlay(gearGroup, blankGeom, 0x94a3b8, 0.42, 24)

  const hubGeom = new THREE.CylinderGeometry(pitchRadius * 0.36, pitchRadius * 0.36, width * 1.15, 16)
  hubGeom.rotateX(Math.PI / 2)
  gearGroup.add(new THREE.Mesh(hubGeom, shaftHoleMat))

  // Helical skewed gear teeth instanced radially along pitch circle
  const toothGeom = new THREE.BoxGeometry(0.011, 0.012, width * 0.94)
  const teethInst = new THREE.InstancedMesh(toothGeom, gearMat, teethCount)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < teethCount; i++) {
    const theta = (i / teethCount) * Math.PI * 2
    dummy.position.set(
      Math.cos(theta) * (pitchRadius + 0.004),
      Math.sin(theta) * (pitchRadius + 0.004),
      0,
    )
    dummy.rotation.set(0.24, 0, theta + Math.PI * 0.5)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    teethInst.setMatrixAt(i, dummy.matrix)
  }
  teethInst.instanceMatrix.needsUpdate = true
  teethInst.computeBoundingSphere()
  teethInst.userData.skipPick = true
  gearGroup.add(teethInst)

  return gearGroup
}

function buildSingleAxleEdu(params: {
  root: THREE.Group
  axleX: number
  isFront: boolean
  motorBinding: PartVisualBinding
  gearboxBinding: PartVisualBinding
  spinBindings: EduSpinBinding[]
  halfShafts: HalfShaftKinematics[]
}): { eduGroup: THREE.Group; gearboxGroup: THREE.Group } {
  const { root, axleX, isFront, motorBinding, gearboxBinding, spinBindings, halfShafts } = params
  const prefix = isFront ? 'Front' : 'Rear'
  const anchorMode: ProportionAnchorMode = isFront ? 'front_axle' : 'rear_axle'
  const explodeSignX = isFront ? 0.2 : -0.22
  const motorOffsetX = isFront ? 0.06 : -0.06

  // Isolated materials for motor binding vs gearbox binding (prevents hover/health bleed)
  const motorHousingMat = makePartMat(0x3a4454, 0.88, 0.26, 0x38bdf8, 1.45)
  motorHousingMat.userData.thermalRole = 'edu_housing'
  const motorSplitGlazingMat = makeGlazingPartMat(0x16202e, 0.24)
  motorSplitGlazingMat.userData.thermalRole = 'edu_housing'
  const statorSteelMat = makePartMat(0x28313e, 0.72, 0.38)
  statorSteelMat.userData.thermalRole = 'edu_stator'
  const copperHairpinMat = makePartMat(0xc46018, 0.94, 0.19, 0xf59e0b, 1.6)
  copperHairpinMat.userData.thermalRole = 'edu_stator'
  const rotorLaminationMat = makePartMat(0x475569, 0.86, 0.28)
  const magnetPoleMat = makePartMat(0x0ea5e9, 0.55, 0.3, 0x38bdf8)
  const shaftSteelMat = makePartMat(0x94a3b8, 0.94, 0.18, 0x000000, 1.55)
  const bushingRubberMat = makePartMat(0x11151b, 0.08, 0.86)
  const bracketMat = makePartMat(0x4b5563, 0.86, 0.3)

  const gbCaseMat = makePartMat(0x2a3442, 0.82, 0.32, 0x38bdf8, 1.35)
  gbCaseMat.userData.thermalRole = 'gearbox'
  const gbGlazingMat = makeGlazingPartMat(0x141d28, 0.26)
  gbGlazingMat.userData.thermalRole = 'gearbox'
  const gbGearSteelMat = makePartMat(0x8b98aa, 0.92, 0.2, 0x000000, 1.5)
  const gbBootRubberMat = makePartMat(0x101318, 0.06, 0.88)
  const gbAxleSteelMat = makePartMat(0x64748b, 0.9, 0.22, 0x000000, 1.4)
  const gbBoltMat = makePartMat(0xa5b1c2, 0.94, 0.22)

  motorBinding.solidMaterials.push(
    motorHousingMat,
    motorSplitGlazingMat,
    statorSteelMat,
    copperHairpinMat,
    rotorLaminationMat,
    magnetPoleMat,
    shaftSteelMat,
    bushingRubberMat,
    bracketMat,
  )
  gearboxBinding.solidMaterials.push(
    gbCaseMat,
    gbGlazingMat,
    gbGearSteelMat,
    gbBootRubberMat,
    gbAxleSteelMat,
    gbBoltMat,
  )

  // =========================================================================
  // PART A: PMSM TRACTION MOTOR (Split Ribbed Case + Hairpin Stator + Rotor)
  // =========================================================================
  const eduGroup = new THREE.Group()
  eduGroup.position.set(axleX, WHEEL_RADIUS_M, 0)
  root.add(eduGroup)

  const housingSubGroup = new THREE.Group()
  eduGroup.add(housingSubGroup)

  // Stator frame core positioned cleanly on motor shaft axis (motorOffsetX, 0.03, 0)
  const mCenterX = motorOffsetX
  const mCenterY = 0.032

  // Outer lower semi-shell + top bolted inspection window casing
  const mainBarrelGeom = new THREE.CylinderGeometry(0.144, 0.144, 0.26, 26, 1, false, Math.PI * 0.22, Math.PI * 1.56)
  mainBarrelGeom.rotateX(Math.PI / 2)
  const mainBarrel = new THREE.Mesh(mainBarrelGeom, motorHousingMat)
  mainBarrel.position.set(mCenterX, mCenterY, 0)
  housingSubGroup.add(mainBarrel)
  addWireframeOverlay(mainBarrel, mainBarrelGeom, 0x64748b, 0.5, 22)

  // Split cast end-bell plates (LH -Z & RH +Z) with perimeter case bolts
  const endBellGeom = new THREE.CylinderGeometry(0.148, 0.148, 0.022, 24)
  endBellGeom.rotateX(Math.PI / 2)
  const rearBellSub = new THREE.Group()
  const rearBell = new THREE.Mesh(endBellGeom, motorHousingMat)
  rearBell.position.set(mCenterX, mCenterY, -0.14)
  rearBellSub.add(rearBell)
  addWireframeOverlay(rearBell, endBellGeom, 0x94a3b8, 0.48, 22)
  eduGroup.add(rearBellSub)

  const frontBellSub = new THREE.Group()
  const frontBell = new THREE.Mesh(endBellGeom, motorHousingMat)
  frontBell.position.set(mCenterX, mCenterY, 0.14)
  frontBellSub.add(frontBell)
  addWireframeOverlay(frontBell, endBellGeom, 0x94a3b8, 0.48, 22)
  eduGroup.add(frontBellSub)

  // External circumferential aluminum cooling ribs (instanced)
  const ribGeom = new THREE.CylinderGeometry(0.16, 0.16, 0.012, 26)
  ribGeom.rotateX(Math.PI / 2)
  const ribTransforms: InstanceTransform[] = []
  for (let i = -3; i <= 3; i++) {
    ribTransforms.push({ position: [mCenterX, mCenterY, i * 0.035] })
  }
  const ribsInst = createInstancedGeometryMesh(ribGeom, motorHousingMat, ribTransforms)
  ribsInst.userData.skipPick = true
  housingSubGroup.add(ribsInst)

  // Removable top split inspection cover shell exposing internal hairpin windings
  const motorTopShellSub = new THREE.Group()
  const topCapGeom = new THREE.CylinderGeometry(0.146, 0.146, 0.25, 24, 1, false, -Math.PI * 0.22, Math.PI * 0.44)
  topCapGeom.rotateX(Math.PI / 2)
  const topCap = new THREE.Mesh(topCapGeom, motorSplitGlazingMat)
  topCap.position.set(mCenterX, mCenterY, 0)
  motorTopShellSub.add(topCap)

  const capBoltPts: Array<[number, number, number]> = []
  for (const bz of [-0.142, 0.142]) {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2
      capBoltPts.push([mCenterX + Math.cos(a) * 0.132, mCenterY + Math.sin(a) * 0.132, bz])
    }
  }
  const motorBolts = createInstancedHexFasteners(capBoltPts, shaftSteelMat, 0.006, 0.01)
  motorBolts.userData.skipPick = true
  motorTopShellSub.add(motorBolts)
  eduGroup.add(motorTopShellSub)

  // Visible internal copper hairpin stator windings (laminated ring + 24x2 flat copper crown loops)
  const statorSubGroup = new THREE.Group()
  const statorStackGeom = new THREE.CylinderGeometry(0.128, 0.128, 0.22, 24, 1, true)
  statorStackGeom.rotateX(Math.PI / 2)
  const statorStack = new THREE.Mesh(statorStackGeom, statorSteelMat)
  statorStack.position.set(mCenterX, mCenterY, 0)
  statorSubGroup.add(statorStack)

  const hairpinCount = 24
  const hairpinGeom = new THREE.BoxGeometry(0.012, 0.022, 0.036)
  const hairpinInst = new THREE.InstancedMesh(hairpinGeom, copperHairpinMat, hairpinCount * 2)
  const dummy = new THREE.Object3D()
  let hIdx = 0
  for (const crownZ of [-0.125, 0.125]) {
    for (let slot = 0; slot < hairpinCount; slot++) {
      const theta = (slot / hairpinCount) * Math.PI * 2
      dummy.position.set(
        mCenterX + Math.cos(theta) * 0.106,
        mCenterY + Math.sin(theta) * 0.106,
        crownZ,
      )
      dummy.rotation.set(0, 0, theta + 0.18)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      hairpinInst.setMatrixAt(hIdx++, dummy.matrix)
    }
  }
  hairpinInst.instanceMatrix.needsUpdate = true
  hairpinInst.computeBoundingSphere()
  statorSubGroup.add(hairpinInst)

  // Copper continuous coil sleeves visible through top window
  const slotCoilGeom = new THREE.CylinderGeometry(0.122, 0.122, 0.225, 22, 1, true)
  slotCoilGeom.rotateX(Math.PI / 2)
  const slotCoil = new THREE.Mesh(slotCoilGeom, copperHairpinMat)
  slotCoil.position.set(mCenterX, mCenterY, 0)
  statorSubGroup.add(slotCoil)
  eduGroup.add(statorSubGroup)

  // Spinning Laminated Rotor Core on Forged Steel Shaft
  const rotorSpinGroup = new THREE.Group()
  rotorSpinGroup.position.set(mCenterX, mCenterY, 0)

  const rotorCoreGeom = new THREE.CylinderGeometry(0.078, 0.078, 0.21, 20)
  rotorCoreGeom.rotateX(Math.PI / 2)
  rotorSpinGroup.add(new THREE.Mesh(rotorCoreGeom, rotorLaminationMat))

  // Embedded V-pole magnet indicator strips so high-speed spin is visually unmistakable
  const magStripGeom = new THREE.BoxGeometry(0.012, 0.012, 0.214)
  const magTransforms: InstanceTransform[] = []
  for (let p = 0; p < 6; p++) {
    const theta = (p / 6) * Math.PI * 2
    magTransforms.push({
      position: [Math.cos(theta) * 0.073, Math.sin(theta) * 0.073, 0],
      rotation: [0, 0, theta],
    })
  }
  const magsInst = createInstancedGeometryMesh(magStripGeom, magnetPoleMat, magTransforms)
  magsInst.userData.skipPick = true
  rotorSpinGroup.add(magsInst)

  const rotorShaftGeom = new THREE.CylinderGeometry(0.022, 0.022, 0.44, 14)
  rotorShaftGeom.rotateX(Math.PI / 2)
  const rotorShaft = new THREE.Mesh(rotorShaftGeom, shaftSteelMat)
  rotorShaft.position.z = -0.05
  rotorSpinGroup.add(rotorShaft)
  eduGroup.add(rotorSpinGroup)

  // Rubberized Subframe Mount Bushings (front & rear hydro-elastomer cradle isolators)
  const mountsSubGroup = new THREE.Group()
  const cradleArmGeom = new THREE.BoxGeometry(0.095, 0.032, 0.068)
  const rubberBushingGeom = new THREE.CylinderGeometry(0.032, 0.032, 0.052, 14)
  rubberBushingGeom.rotateX(Math.PI / 2)
  const bushSleeveGeom = new THREE.CylinderGeometry(0.014, 0.014, 0.058, 12)
  bushSleeveGeom.rotateX(Math.PI / 2)
  for (const [mx, my, mz] of [
    [mCenterX + 0.14, -0.07, -0.1],
    [mCenterX + 0.14, -0.07, 0.1],
    [-0.14, -0.09, 0.0],
  ] as const) {
    const arm = new THREE.Mesh(cradleArmGeom, bracketMat)
    arm.position.set(mx, my + 0.012, mz)
    mountsSubGroup.add(arm)

    const bush = new THREE.Mesh(rubberBushingGeom, bushingRubberMat)
    bush.position.set(mx + (mx > 0 ? 0.03 : -0.03), my, mz)
    mountsSubGroup.add(bush)

    const sleeve = new THREE.Mesh(bushSleeveGeom, shaftSteelMat)
    sleeve.position.copy(bush.position)
    mountsSubGroup.add(sleeve)
  }
  eduGroup.add(mountsSubGroup)

  // Pre-tag EDU sub-assemblies & spin metadata before parent registration
  tagSubAssembly(housingSubGroup, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subComponentName: `${prefix} Split Cast-Al Motor Housing`,
    explodeVector: new THREE.Vector3(0, -0.08, 0),
  })
  tagSubAssembly(rearBellSub, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subComponentName: `${prefix} Split Cast-Al Motor Housing`,
    explodeVector: new THREE.Vector3(0, 0, -0.15),
  })
  tagSubAssembly(frontBellSub, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subComponentName: `${prefix} Split Cast-Al Motor Housing`,
    explodeVector: new THREE.Vector3(0, 0, 0.15),
  })
  tagSubAssembly(motorTopShellSub, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subComponentName: `${prefix} Split Cast-Al Motor Housing`,
    explodeVector: new THREE.Vector3(0, 0.24, 0),
  })
  tagSubAssembly(statorSubGroup, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subComponentName: `${prefix} Copper Hairpin Stator Windings`,
    explodeVector: new THREE.Vector3(0, 0.06, 0),
  })
  tagSubAssembly(rotorSpinGroup, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subComponentName: `${prefix} Laminated IPM Rotor & Shaft`,
    explodeVector: new THREE.Vector3(0, 0.03, 0.16),
  })
  rotorSpinGroup.userData.spinAxis = 'z'
  rotorSpinGroup.userData.spinRatio = 8.9
  rotorSpinGroup.userData.spinDir = -1
  rotorSpinGroup.userData.spinSource = 'motor'
  tagSubAssembly(mountsSubGroup, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subComponentName: `${prefix} Rubberized Subframe Mount Bushings`,
    explodeVector: new THREE.Vector3(0, -0.14, 0),
  })

  registerPartGroup(
    motorBinding,
    eduGroup,
    new THREE.Vector3(explodeSignX, -0.05, 0.0),
    anchorMode,
    0,
    0,
    EDU_SUBSYSTEM,
    `${prefix} Ribbed Cast-Al PMSM Housing`,
  )
  appendSubLocalExplode(motorBinding, housingSubGroup, new THREE.Vector3(0, -0.08, 0))
  appendSubLocalExplode(motorBinding, rearBellSub, new THREE.Vector3(0, 0, -0.15))
  appendSubLocalExplode(motorBinding, frontBellSub, new THREE.Vector3(0, 0, 0.15))
  appendSubLocalExplode(motorBinding, motorTopShellSub, new THREE.Vector3(0, 0.24, 0))
  appendSubLocalExplode(motorBinding, statorSubGroup, new THREE.Vector3(0, 0.06, 0))
  appendSubLocalExplode(motorBinding, rotorSpinGroup, new THREE.Vector3(0, 0.03, 0.16))
  appendSubLocalExplode(motorBinding, mountsSubGroup, new THREE.Vector3(0, -0.14, 0))

  spinBindings.push({ obj: rotorSpinGroup, ratio: 8.9, spinDir: -1, spinSource: 'motor' })

  // =========================================================================
  // PART B: HELICAL REDUCTION GEARBOX, DIFFERENTIAL CAGE & CV HALF-SHAFTS
  // =========================================================================
  const gearboxGroup = new THREE.Group()
  gearboxGroup.position.set(axleX, WHEEL_RADIUS_M, 0)
  root.add(gearboxGroup)

  // Translucent-ribbed gearbox shell on -Z end-bell exposing internal gearset
  const gbShellSubGroup = new THREE.Group()
  const gbDrumGeom = new THREE.CylinderGeometry(0.132, 0.138, 0.14, 22)
  gbDrumGeom.rotateX(Math.PI / 2)
  const gbDrum = new THREE.Mesh(gbDrumGeom, gbGlazingMat)
  gbDrum.position.set(mCenterX * 0.5, 0.015, -0.225)
  gbShellSubGroup.add(gbDrum)
  addWireframeOverlay(gbDrum, gbDrumGeom, 0x94a3b8, 0.58, 20)

  const gbRibGeom = new THREE.BoxGeometry(0.24, 0.012, 0.135)
  const gbRibTransforms: InstanceTransform[] = []
  for (let r = -2; r <= 2; r++) {
    gbRibTransforms.push({ position: [mCenterX * 0.5, 0.015 + r * 0.044, -0.225] })
  }
  const gbRibsInst = createInstancedGeometryMesh(gbRibGeom, gbCaseMat, gbRibTransforms)
  gbRibsInst.userData.skipPick = true
  gbShellSubGroup.add(gbRibsInst)
  const gbBoltPts: Array<[number, number, number]> = []
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2
    gbBoltPts.push([
      mCenterX * 0.5 + Math.cos(a) * 0.118,
      0.015 + Math.sin(a) * 0.118,
      -0.295,
    ])
  }
  const gbCaseBolts = createInstancedHexFasteners(gbBoltPts, gbBoltMat, 0.006, 0.01)
  gbCaseBolts.userData.skipPick = true
  gbShellSubGroup.add(gbCaseBolts)
  gearboxGroup.add(gbShellSubGroup)

  // Helical Reduction Gearset (Input Pinion @ 8.9x speed + Bull Gear @ 1.0x speed)
  const gearsSubGroup = new THREE.Group()
  const pinionSpinGroup = buildHelicalGearMesh(0.038, 0.042, 14, gbGearSteelMat, gbAxleSteelMat)
  pinionSpinGroup.position.set(mCenterX, mCenterY, -0.22)
  gearsSubGroup.add(pinionSpinGroup)

  const bullGearSpinGroup = buildHelicalGearMesh(0.105, 0.046, 30, gbGearSteelMat, gbAxleSteelMat)
  bullGearSpinGroup.position.set(0, 0, -0.22)
  gearsSubGroup.add(bullGearSpinGroup)
  gearboxGroup.add(gearsSubGroup)

  // Differential Carrier Cage centered on wheel axis (z = 0, x = 0, y = 0)
  const diffSpinGroup = new THREE.Group()
  const diffCarrierGeom = new THREE.CylinderGeometry(0.072, 0.072, 0.16, 16)
  diffCarrierGeom.rotateX(Math.PI / 2)
  const diffCarrier = new THREE.Mesh(diffCarrierGeom, gbCaseMat)
  diffSpinGroup.add(diffCarrier)
  addWireframeOverlay(diffCarrier, diffCarrierGeom, 0x64748b, 0.55, 22)

  // Open window bevel spider pin + twin planet gears inside carrier
  const spiderPinGeom = new THREE.CylinderGeometry(0.011, 0.011, 0.12, 10)
  const spiderPin = new THREE.Mesh(spiderPinGeom, gbGearSteelMat)
  diffSpinGroup.add(spiderPin)
  const spiderGearGeom = new THREE.CylinderGeometry(0.028, 0.022, 0.022, 12)
  for (const sy of [-0.036, 0.036]) {
    const sg = new THREE.Mesh(spiderGearGeom, gbGearSteelMat)
    sg.position.y = sy
    diffSpinGroup.add(sg)
  }
  gearboxGroup.add(diffSpinGroup)

  // LH & RH CV Half-Shafts with Corrugated Pleated Neoprene Boots & Outboard Joints
  const halfShaftsSubGroup = new THREE.Group()
  const bootGeom = createPleatedBootGeometry()
  const rzeppaCupGeom = new THREE.CylinderGeometry(0.04, 0.034, 0.068, 16)
  rzeppaCupGeom.rotateX(Math.PI / 2)
  const halfShaftGeom = new THREE.CylinderGeometry(0.02, 0.02, 0.62, 12)
  halfShaftGeom.rotateX(Math.PI / 2)

  const shaftRotors: THREE.Group[] = []
  const shaftPivots: Array<{ pivot: THREE.Group; side: number }> = []
  const shaftSplineTabGeom = new THREE.BoxGeometry(0.048, 0.01, 0.06)
  for (const side of [-1, 1] as const) {
    // Non-spinning articulation pivot seated at differential stub (z = side * 0.11)
    const plungePivot = new THREE.Group()
    plungePivot.position.set(0, 0, side * 0.11)
    const sideShaftRotor = new THREE.Group()

    const shaftBar = new THREE.Mesh(halfShaftGeom, gbAxleSteelMat)
    shaftBar.position.z = side * 0.31
    sideShaftRotor.add(shaftBar)

    // Machined spline collar & balance rib so high-speed CV axle spin is visibly crisp
    const splineTabTransforms: InstanceTransform[] = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map(
      (sAng) => ({
        position: [Math.cos(sAng) * 0.012, Math.sin(sAng) * 0.012, side * 0.31],
        rotation: [0, 0, sAng],
      }),
    )
    const splineTabsInst = createInstancedGeometryMesh(
      shaftSplineTabGeom,
      gbGearSteelMat,
      splineTabTransforms,
    )
    splineTabsInst.userData.skipPick = true
    sideShaftRotor.add(splineTabsInst)

    const innerBoot = new THREE.Mesh(bootGeom, gbBootRubberMat)
    innerBoot.position.z = side * 0.1
    if (side < 0) innerBoot.scale.z = -1
    sideShaftRotor.add(innerBoot)

    const outerBoot = new THREE.Mesh(bootGeom, gbBootRubberMat)
    outerBoot.position.z = side * 0.51
    if (side > 0) outerBoot.scale.z = -1
    sideShaftRotor.add(outerBoot)

    const outerCup = new THREE.Mesh(rzeppaCupGeom, gbCaseMat)
    outerCup.position.z = side * 0.58
    sideShaftRotor.add(outerCup)

    plungePivot.add(sideShaftRotor)
    halfShaftsSubGroup.add(plungePivot)
    shaftRotors.push(sideShaftRotor)
    shaftPivots.push({ pivot: plungePivot, side })
    halfShafts.push({
      isFront,
      side,
      baseSpanZ: 0.62,
      pivotGroup: plungePivot,
    })
  }
  gearboxGroup.add(halfShaftsSubGroup)

  // Tag gearbox components & register spin drivers
  tagSubAssembly(gbShellSubGroup, {
    partId: 'reduction_gearbox',
    partName: 'Single-Speed Reduction Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subComponentName: `${prefix} Reduction Gearbox Housing`,
    explodeVector: new THREE.Vector3(-0.08, 0.12, -0.24),
  })
  tagSubAssembly(gearsSubGroup, {
    partId: 'reduction_gearbox',
    partName: 'Single-Speed Reduction Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subComponentName: `${prefix} Helical Reduction Gearset`,
    explodeVector: new THREE.Vector3(-0.1, 0.04, -0.14),
  })
  tagSubAssembly(diffSpinGroup, {
    partId: 'reduction_gearbox',
    partName: 'Single-Speed Reduction Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subComponentName: `${prefix} Differential Spider Carrier Cage`,
    explodeVector: new THREE.Vector3(0, -0.1, 0),
  })
  tagSubAssembly(halfShaftsSubGroup, {
    partId: 'reduction_gearbox',
    partName: 'Single-Speed Reduction Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subComponentName: `${prefix} CV Half-Shafts & Pleated Boots`,
    explodeVector: new THREE.Vector3(0, -0.12, 0),
  })
  for (const sr of shaftRotors) {
    sr.userData.spinAxis = 'z'
    sr.userData.spinRatio = 1.0
    sr.userData.spinDir = 1
    sr.userData.spinSource = 'wheel'
    spinBindings.push({ obj: sr, ratio: 1.0, spinDir: 1, spinSource: 'wheel' })
  }
  pinionSpinGroup.userData.spinAxis = 'z'
  pinionSpinGroup.userData.spinRatio = 8.9
  pinionSpinGroup.userData.spinDir = -1
  pinionSpinGroup.userData.spinSource = 'motor'
  bullGearSpinGroup.userData.spinAxis = 'z'
  bullGearSpinGroup.userData.spinRatio = 1.0
  bullGearSpinGroup.userData.spinDir = 1
  bullGearSpinGroup.userData.spinSource = 'wheel'
  diffSpinGroup.userData.spinAxis = 'z'
  diffSpinGroup.userData.spinRatio = 1.0
  diffSpinGroup.userData.spinDir = 1
  diffSpinGroup.userData.spinSource = 'wheel'

  spinBindings.push(
    { obj: pinionSpinGroup, ratio: 8.9, spinDir: -1, spinSource: 'motor' },
    { obj: bullGearSpinGroup, ratio: 1.0, spinDir: 1, spinSource: 'wheel' },
    { obj: diffSpinGroup, ratio: 1.0, spinDir: 1, spinSource: 'wheel' },
  )

  registerPartGroup(
    gearboxBinding,
    gearboxGroup,
    new THREE.Vector3(isFront ? -0.12 : 0.12, -0.08, 0.0),
    anchorMode,
    0,
    0,
    EDU_SUBSYSTEM,
    `${prefix} Reduction Gearbox & Differential`,
  )
  appendSubLocalExplode(gearboxBinding, gbShellSubGroup, new THREE.Vector3(-0.08, 0.12, -0.24))
  appendSubLocalExplode(gearboxBinding, gearsSubGroup, new THREE.Vector3(-0.1, 0.04, -0.14))
  appendSubLocalExplode(gearboxBinding, diffSpinGroup, new THREE.Vector3(0, -0.1, 0))
  appendSubLocalExplode(gearboxBinding, halfShaftsSubGroup, new THREE.Vector3(0, -0.12, 0))
  for (const sp of shaftPivots) {
    appendSubLocalExplode(gearboxBinding, sp.pivot, new THREE.Vector3(0, 0, sp.side * 0.16))
  }

  return { eduGroup, gearboxGroup }
}

export function buildDrivetrainAssembly(root: THREE.Group): DrivetrainAssemblyBuildResult {
  const motorBinding = createPartBinding(
    'pmsm_motor',
    'PMSM Stator & Gearbox',
    'powertrain_drive',
    true,
    new THREE.Vector3(BASE_AXLE_HALF_X, WHEEL_RADIUS_M, 0),
  )
  const gearboxBinding = createPartBinding(
    'reduction_gearbox',
    'Single-Speed Reduction Gearbox',
    'powertrain_drive',
    false,
    new THREE.Vector3(BASE_AXLE_HALF_X, WHEEL_RADIUS_M, -0.18),
  )

  const eduSpinBindings: EduSpinBinding[] = []
  const halfShafts: HalfShaftKinematics[] = []

  const frontBuilt = buildSingleAxleEdu({
    root,
    axleX: BASE_AXLE_HALF_X,
    isFront: true,
    motorBinding,
    gearboxBinding,
    spinBindings: eduSpinBindings,
    halfShafts,
  })

  const rearBuilt = buildSingleAxleEdu({
    root,
    axleX: -BASE_AXLE_HALF_X,
    isFront: false,
    motorBinding,
    gearboxBinding,
    spinBindings: eduSpinBindings,
    halfShafts,
  })

  // Default to FWD until ViewportEngine syncs vehicle archetype / motor spec (RWD or Dual AWD)
  rearBuilt.eduGroup.visible = false
  rearBuilt.gearboxGroup.visible = false

  return {
    motorBinding,
    gearboxBinding,
    frontEduGroup: frontBuilt.eduGroup,
    rearEduGroup: rearBuilt.eduGroup,
    frontGearboxGroup: frontBuilt.gearboxGroup,
    rearGearboxGroup: rearBuilt.gearboxGroup,
    eduSpinBindings,
    halfShafts,
  }
}
