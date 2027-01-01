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
    moduleId: meta.moduleId,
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

  const webRecessGeom = new THREE.CylinderGeometry(pitchRadius * 0.72, pitchRadius * 0.72, width * 0.86, 20)
  webRecessGeom.rotateX(Math.PI / 2)
  gearGroup.add(new THREE.Mesh(webRecessGeom, shaftHoleMat))

  const hubGeom = new THREE.CylinderGeometry(pitchRadius * 0.36, pitchRadius * 0.36, width * 1.18, 16)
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
  const idPrefix = isFront ? 'front' : 'rear'
  const anchorMode: ProportionAnchorMode = isFront ? 'front_axle' : 'rear_axle'
  const explodeSignX = isFront ? 0.2 : -0.22
  const motorOffsetX = isFront ? 0.06 : -0.06

  // Isolated materials for motor binding vs gearbox binding (prevents hover/health bleed)
  const motorHousingMat = makePartMat(0x4b5563, 0.88, 0.26, 0x38bdf8, 1.45)
  motorHousingMat.userData.thermalRole = 'edu_housing'
  const motorSplitGlazingMat = makeGlazingPartMat(0x16202e, 0.24)
  motorSplitGlazingMat.userData.thermalRole = 'edu_housing'
  const statorSteelMat = makePartMat(0x28313e, 0.76, 0.36)
  statorSteelMat.userData.thermalRole = 'edu_stator'
  const copperHairpinMat = makePartMat(0xc46018, 0.94, 0.19, 0xf59e0b, 1.6)
  copperHairpinMat.userData.thermalRole = 'edu_stator'
  const rotorLaminationMat = makePartMat(0x475569, 0.86, 0.28)
  const magnetPoleMat = makePartMat(0x0ea5e9, 0.55, 0.3, 0x38bdf8)
  const shaftSteelMat = makePartMat(0xa6b2c4, 0.94, 0.18, 0x000000, 1.55)
  const bushingRubberMat = makePartMat(0x11151b, 0.08, 0.86)
  const bracketMat = makePartMat(0x4b5563, 0.86, 0.3)

  const gbCaseMat = makePartMat(0x3a4454, 0.84, 0.3, 0x38bdf8, 1.4)
  gbCaseMat.userData.thermalRole = 'gearbox'
  const gbGlazingMat = makeGlazingPartMat(0x141d28, 0.26)
  gbGlazingMat.userData.thermalRole = 'gearbox'
  const gbGearSteelMat = makePartMat(0x94a3b8, 0.92, 0.19, 0x000000, 1.55)
  const gbBootRubberMat = makePartMat(0x101318, 0.06, 0.88)
  const gbAxleSteelMat = makePartMat(0x64748b, 0.92, 0.22, 0x000000, 1.45)
  const gbBoltMat = makePartMat(0xa8b5c7, 0.94, 0.2)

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
  // PART A: PMSM TRACTION MOTOR (Ribbed Cast Casing + Jacket Rings + Stator + IPM Rotor)
  // =========================================================================
  const eduGroup = new THREE.Group()
  eduGroup.position.set(axleX, WHEEL_RADIUS_M, 0)
  root.add(eduGroup)

  const housingSubGroup = new THREE.Group()
  eduGroup.add(housingSubGroup)

  const mCenterX = motorOffsetX
  const mCenterY = 0.032

  // Outer lower semi-shell + helical cooling jacket channel rings
  const mainBarrelGeom = new THREE.CylinderGeometry(
    0.144,
    0.144,
    0.26,
    26,
    1,
    false,
    Math.PI * 0.22,
    Math.PI * 1.56,
  )
  mainBarrelGeom.rotateX(Math.PI / 2)
  const mainBarrel = new THREE.Mesh(mainBarrelGeom, motorHousingMat)
  mainBarrel.position.set(mCenterX, mCenterY, 0)
  housingSubGroup.add(mainBarrel)
  addWireframeOverlay(mainBarrel, mainBarrelGeom, 0x64748b, 0.5, 22)

  // 9 circumferential extruded aluminum cooling jacket rings + coolant jacket inlet/outlet bosses
  const ribGeom = new THREE.CylinderGeometry(0.162, 0.162, 0.011, 26)
  ribGeom.rotateX(Math.PI / 2)
  const ribTransforms: InstanceTransform[] = []
  for (let i = -4; i <= 4; i++) {
    ribTransforms.push({ position: [mCenterX, mCenterY, i * 0.028] })
  }
  const ribsInst = createInstancedGeometryMesh(ribGeom, motorHousingMat, ribTransforms)
  ribsInst.userData.skipPick = true
  housingSubGroup.add(ribsInst)

  // Longitudinal axial stiffening ribs along flanks
  const axialRibGeom = new THREE.BoxGeometry(0.012, 0.018, 0.25)
  for (const side of [-1, 1] as const) {
    const axialRib = new THREE.Mesh(axialRibGeom, motorHousingMat)
    axialRib.position.set(mCenterX + side * 0.152, mCenterY - 0.01, 0)
    housingSubGroup.add(axialRib)
  }

  // Twin water-jacket coolant manifold bosses on housing flank
  const jacketPortGeom = new THREE.CylinderGeometry(0.014, 0.014, 0.036, 12)
  for (const jz of [-0.085, 0.085]) {
    const jPort = new THREE.Mesh(jacketPortGeom, shaftSteelMat)
    jPort.position.set(mCenterX + 0.12, mCenterY + 0.11, jz)
    jPort.rotation.z = -0.6
    housingSubGroup.add(jPort)
  }

  // Split cast end-bell plates (LH -Z drive end & RH +Z resolver end)
  const endBellGeom = new THREE.CylinderGeometry(0.15, 0.15, 0.024, 24)
  endBellGeom.rotateX(Math.PI / 2)
  const bearingBossGeom = new THREE.CylinderGeometry(0.048, 0.054, 0.016, 16)
  bearingBossGeom.rotateX(Math.PI / 2)

  const rearBellSub = new THREE.Group()
  const rearBell = new THREE.Mesh(endBellGeom, motorHousingMat)
  rearBell.position.set(mCenterX, mCenterY, -0.14)
  rearBellSub.add(rearBell)
  const rearBoss = new THREE.Mesh(bearingBossGeom, shaftSteelMat)
  rearBoss.position.set(mCenterX, mCenterY, -0.154)
  rearBellSub.add(rearBoss)
  addWireframeOverlay(rearBell, endBellGeom, 0x94a3b8, 0.48, 22)
  eduGroup.add(rearBellSub)

  const frontBellSub = new THREE.Group()
  const frontBell = new THREE.Mesh(endBellGeom, motorHousingMat)
  frontBell.position.set(mCenterX, mCenterY, 0.14)
  frontBellSub.add(frontBell)
  const resolverCap = new THREE.Mesh(bearingBossGeom, motorHousingMat)
  resolverCap.position.set(mCenterX, mCenterY, 0.154)
  frontBellSub.add(resolverCap)
  addWireframeOverlay(frontBell, endBellGeom, 0x94a3b8, 0.48, 22)
  eduGroup.add(frontBellSub)

  // Removable top split inspection cover shell + 3-phase terminal gland block + bolts
  const motorTopShellSub = new THREE.Group()
  const topCapGeom = new THREE.CylinderGeometry(
    0.146,
    0.146,
    0.25,
    24,
    1,
    false,
    -Math.PI * 0.22,
    Math.PI * 0.44,
  )
  topCapGeom.rotateX(Math.PI / 2)
  const topCap = new THREE.Mesh(topCapGeom, motorSplitGlazingMat)
  topCap.position.set(mCenterX, mCenterY, 0)
  motorTopShellSub.add(topCap)

  const termBox = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.026, 0.092), motorHousingMat)
  termBox.position.set(mCenterX, mCenterY + 0.152, 0.03)
  motorTopShellSub.add(termBox)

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

  // Visible internal laminated stator core + tooth ribs + copper end-winding crowns
  const statorSubGroup = new THREE.Group()
  const statorStackGeom = new THREE.CylinderGeometry(0.129, 0.129, 0.215, 24, 1, true)
  statorStackGeom.rotateX(Math.PI / 2)
  const statorStack = new THREE.Mesh(statorStackGeom, statorSteelMat)
  statorStack.position.set(mCenterX, mCenterY, 0)
  statorSubGroup.add(statorStack)

  // Stator lamination stack bands (instanced thin steel ring rings for laminated look)
  const lamRingGeom = new THREE.CylinderGeometry(0.133, 0.133, 0.014, 24, 1, true)
  lamRingGeom.rotateX(Math.PI / 2)
  const lamRingTransforms: InstanceTransform[] = []
  for (let l = -4; l <= 4; l++) {
    lamRingTransforms.push({ position: [mCenterX, mCenterY, l * 0.023] })
  }
  const lamRingsInst = createInstancedGeometryMesh(lamRingGeom, statorSteelMat, lamRingTransforms)
  lamRingsInst.userData.skipPick = true
  statorSubGroup.add(lamRingsInst)

  const hairpinCount = 24
  const hairpinGeom = new THREE.BoxGeometry(0.012, 0.024, 0.038)
  const hairpinInst = new THREE.InstancedMesh(hairpinGeom, copperHairpinMat, hairpinCount * 2)
  const dummy = new THREE.Object3D()
  let hIdx = 0
  for (const crownZ of [-0.124, 0.124]) {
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

  // Copper slot coils & crown end-turn collector rings
  const slotCoilGeom = new THREE.CylinderGeometry(0.122, 0.122, 0.222, 22, 1, true)
  slotCoilGeom.rotateX(Math.PI / 2)
  const slotCoil = new THREE.Mesh(slotCoilGeom, copperHairpinMat)
  slotCoil.position.set(mCenterX, mCenterY, 0)
  statorSubGroup.add(slotCoil)

  const endTurnRingGeom = new THREE.TorusGeometry(0.108, 0.011, 10, 24)
  for (const rz of [-0.126, 0.126]) {
    const endRing = new THREE.Mesh(endTurnRingGeom, copperHairpinMat)
    endRing.position.set(mCenterX, mCenterY, rz)
    statorSubGroup.add(endRing)
  }
  eduGroup.add(statorSubGroup)

  // Permanent-Magnet Rotor with V-Pole Magnets & Splined Output Shaft
  const rotorSpinGroup = new THREE.Group()
  rotorSpinGroup.position.set(mCenterX, mCenterY, 0)

  const rotorCoreGeom = new THREE.CylinderGeometry(0.078, 0.078, 0.21, 20)
  rotorCoreGeom.rotateX(Math.PI / 2)
  rotorSpinGroup.add(new THREE.Mesh(rotorCoreGeom, rotorLaminationMat))

  // Embedded V-pole magnet indicator strips (12 angled poles in 6 V-pairs)
  const magStripGeom = new THREE.BoxGeometry(0.01, 0.011, 0.214)
  const magTransforms: InstanceTransform[] = []
  for (let p = 0; p < 6; p++) {
    const theta = (p / 6) * Math.PI * 2
    for (const vOff of [-0.12, 0.12]) {
      magTransforms.push({
        position: [Math.cos(theta + vOff) * 0.071, Math.sin(theta + vOff) * 0.071, 0],
        rotation: [0, 0, theta + vOff * 1.4],
      })
    }
  }
  const magsInst = createInstancedGeometryMesh(magStripGeom, magnetPoleMat, magTransforms)
  magsInst.userData.skipPick = true
  rotorSpinGroup.add(magsInst)

  // Balance end-plates on rotor faces
  const balPlateGeom = new THREE.CylinderGeometry(0.074, 0.074, 0.008, 18)
  balPlateGeom.rotateX(Math.PI / 2)
  for (const bz of [-0.108, 0.108]) {
    const bp = new THREE.Mesh(balPlateGeom, shaftSteelMat)
    bp.position.z = bz
    rotorSpinGroup.add(bp)
  }

  // Forged steel rotor shaft + machined output spline teeth extending to gearbox pinion
  const rotorShaftGeom = new THREE.CylinderGeometry(0.022, 0.022, 0.45, 16)
  rotorShaftGeom.rotateX(Math.PI / 2)
  const rotorShaft = new THREE.Mesh(rotorShaftGeom, shaftSteelMat)
  rotorShaft.position.z = -0.055
  rotorSpinGroup.add(rotorShaft)

  const splineToothGeom = new THREE.BoxGeometry(0.005, 0.006, 0.075)
  const splineTransforms: InstanceTransform[] = []
  for (let s = 0; s < 10; s++) {
    const ang = (s / 10) * Math.PI * 2
    splineTransforms.push({
      position: [Math.cos(ang) * 0.023, Math.sin(ang) * 0.023, -0.225],
      rotation: [0, 0, ang],
    })
  }
  const outputSplines = createInstancedGeometryMesh(splineToothGeom, shaftSteelMat, splineTransforms)
  outputSplines.userData.skipPick = true
  rotorSpinGroup.add(outputSplines)
  eduGroup.add(rotorSpinGroup)

  // Rubberized Subframe Mount Bushings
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

  // Tag every PMSM sub-part before parent registration
  tagSubPart(housingSubGroup, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subPartId: `${idPrefix}_pmsm_casing_jacket`,
    subPartName: `${prefix} Ribbed Cast-Al Motor Casing & Cooling Jacket`,
    explodeVector: new THREE.Vector3(0, -0.08, 0),
  })
  tagSubPart(rearBellSub, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subPartId: `${idPrefix}_pmsm_rear_endbell`,
    subPartName: `${prefix} Drive-End Bell & Bearing Boss`,
    explodeVector: new THREE.Vector3(0, 0, -0.15),
  })
  tagSubPart(frontBellSub, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subPartId: `${idPrefix}_pmsm_front_endbell`,
    subPartName: `${prefix} Resolver End Bell & Housing Cap`,
    explodeVector: new THREE.Vector3(0, 0, 0.15),
  })
  tagSubPart(motorTopShellSub, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subPartId: `${idPrefix}_pmsm_top_cover`,
    subPartName: `${prefix} Bolted Motor Top Cover & Terminal Block`,
    explodeVector: new THREE.Vector3(0, 0.24, 0),
  })
  tagSubPart(statorSubGroup, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subPartId: `${idPrefix}_pmsm_stator_windings`,
    subPartName: `${prefix} Laminated Stator Core & Copper End-Windings`,
    explodeVector: new THREE.Vector3(0, 0.06, 0),
  })
  tagSubPart(rotorSpinGroup, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subPartId: `${idPrefix}_pmsm_rotor_shaft`,
    subPartName: `${prefix} Permanent-Magnet Rotor & Splined Output Shaft`,
    explodeVector: new THREE.Vector3(0, 0.03, 0.16),
  })
  rotorSpinGroup.userData.spinAxis = 'z'
  rotorSpinGroup.userData.spinRatio = 8.9
  rotorSpinGroup.userData.spinDir = -1
  rotorSpinGroup.userData.spinSource = 'motor'

  tagSubPart(mountsSubGroup, {
    partId: 'pmsm_motor',
    partName: 'PMSM Stator & Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subPartId: `${idPrefix}_pmsm_subframe_mounts`,
    subPartName: `${prefix} Rubberized Subframe Mount Bushings`,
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
    `${prefix} Ribbed Cast-Al Motor Casing & Cooling Jacket`,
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
  // PART B: MULTI-STAGE HELICAL REDUCTION GEARBOX, DIFFERENTIAL & CV HALF-SHAFTS
  // =========================================================================
  const gearboxGroup = new THREE.Group()
  gearboxGroup.position.set(axleX, WHEEL_RADIUS_M, 0)
  root.add(gearboxGroup)

  // Ribbed cast-aluminum reduction gearbox casing + stiffening webs + perimeter M8 bolts
  const gbShellSubGroup = new THREE.Group()
  const gbDrumGeom = new THREE.CylinderGeometry(0.136, 0.142, 0.16, 22)
  gbDrumGeom.rotateX(Math.PI / 2)
  const gbDrum = new THREE.Mesh(gbDrumGeom, gbGlazingMat)
  gbDrum.position.set(mCenterX * 0.5, 0.015, -0.225)
  gbShellSubGroup.add(gbDrum)
  addWireframeOverlay(gbDrum, gbDrumGeom, 0x94a3b8, 0.58, 20)

  const gbRibGeom = new THREE.BoxGeometry(0.26, 0.013, 0.155)
  const gbRibTransforms: InstanceTransform[] = []
  for (let r = -3; r <= 3; r++) {
    gbRibTransforms.push({ position: [mCenterX * 0.5, 0.015 + r * 0.038, -0.225] })
  }
  const gbRibsInst = createInstancedGeometryMesh(gbRibGeom, gbCaseMat, gbRibTransforms)
  gbRibsInst.userData.skipPick = true
  gbShellSubGroup.add(gbRibsInst)

  // Radial diagonal stiffening gussets & magnetic oil drain/fill plug
  const gbGussetGeom = new THREE.BoxGeometry(0.012, 0.24, 0.15)
  for (const gx of [-0.04, 0.04]) {
    const gusset = new THREE.Mesh(gbGussetGeom, gbCaseMat)
    gusset.position.set(mCenterX * 0.5 + gx, 0.015, -0.225)
    gbShellSubGroup.add(gusset)
  }

  const gbBoltPts: Array<[number, number, number]> = []
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    gbBoltPts.push([
      mCenterX * 0.5 + Math.cos(a) * 0.122,
      0.015 + Math.sin(a) * 0.122,
      -0.305,
    ])
  }
  const gbCaseBolts = createInstancedHexFasteners(gbBoltPts, gbBoltMat, 0.006, 0.01)
  gbCaseBolts.userData.skipPick = true
  gbShellSubGroup.add(gbCaseBolts)
  gearboxGroup.add(gbShellSubGroup)

  // Multi-Stage Helical Reduction Gearset (Input Pinion + Compound Countershaft + Bull Gear)
  const gearsSubGroup = new THREE.Group()
  const pinionSpinGroup = buildHelicalGearMesh(0.038, 0.042, 14, gbGearSteelMat, gbAxleSteelMat)
  pinionSpinGroup.position.set(mCenterX, mCenterY, -0.24)
  gearsSubGroup.add(pinionSpinGroup)

  // Intermediate compound helical layshaft stage bridging input pinion & final bull gear
  const layshaftSpinGroup = new THREE.Group()
  layshaftSpinGroup.position.set(mCenterX * 0.45, mCenterY + 0.055, -0.22)
  const interDrivenGear = buildHelicalGearMesh(0.068, 0.034, 22, gbGearSteelMat, gbAxleSteelMat)
  interDrivenGear.position.z = -0.02
  layshaftSpinGroup.add(interDrivenGear)
  const interPinionGear = buildHelicalGearMesh(0.034, 0.036, 13, gbGearSteelMat, gbAxleSteelMat)
  interPinionGear.position.z = 0.022
  layshaftSpinGroup.add(interPinionGear)
  gearsSubGroup.add(layshaftSpinGroup)

  const bullGearSpinGroup = buildHelicalGearMesh(0.105, 0.046, 30, gbGearSteelMat, gbAxleSteelMat)
  bullGearSpinGroup.position.set(0, 0, -0.198)
  gearsSubGroup.add(bullGearSpinGroup)
  gearboxGroup.add(gearsSubGroup)

  // Differential Housing & Spider Carrier Cage centered on wheel axis (z = 0, x = 0, y = 0)
  const diffSpinGroup = new THREE.Group()
  const diffOuterShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.088, 0.036, 20).rotateX(Math.PI / 2),
    gbCaseMat,
  )
  diffOuterShell.position.z = -0.065
  diffSpinGroup.add(diffOuterShell)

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

  // LH & RH Forged Steel Half-Shafts & Inner/Outer Pleated CV Boots
  const halfShaftsSubGroup = new THREE.Group()
  const bootGeom = createPleatedBootGeometry()
  const bootBandGeom = new THREE.TorusGeometry(0.041, 0.0035, 8, 16)
  const rzeppaCupGeom = new THREE.CylinderGeometry(0.04, 0.034, 0.068, 16)
  rzeppaCupGeom.rotateX(Math.PI / 2)
  const halfShaftGeom = new THREE.CylinderGeometry(0.02, 0.02, 0.62, 12)
  halfShaftGeom.rotateX(Math.PI / 2)

  const shaftRotors: THREE.Group[] = []
  const shaftPivots: Array<{ pivot: THREE.Group; side: number }> = []
  const cvBootGroups: Array<{ group: THREE.Group; side: number }> = []
  const shaftSplineTabGeom = new THREE.BoxGeometry(0.048, 0.01, 0.06)

  for (const side of [-1, 1] as const) {
    const plungePivot = new THREE.Group()
    plungePivot.position.set(0, 0, side * 0.11)
    const sideShaftRotor = new THREE.Group()

    const shaftBar = new THREE.Mesh(halfShaftGeom, gbAxleSteelMat)
    shaftBar.position.z = side * 0.31
    sideShaftRotor.add(shaftBar)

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

    const outerCup = new THREE.Mesh(rzeppaCupGeom, gbCaseMat)
    outerCup.position.z = side * 0.58
    sideShaftRotor.add(outerCup)

    // Dedicated inner & outer CV boot sub-group so boots isolate independently while spinning with axle
    const bootsSub = new THREE.Group()
    const innerBoot = new THREE.Mesh(bootGeom, gbBootRubberMat)
    innerBoot.position.z = side * 0.1
    if (side < 0) innerBoot.scale.z = -1
    bootsSub.add(innerBoot)

    const innerBand = new THREE.Mesh(bootBandGeom, gbBoltMat)
    innerBand.position.z = side * 0.078
    bootsSub.add(innerBand)

    const outerBoot = new THREE.Mesh(bootGeom, gbBootRubberMat)
    outerBoot.position.z = side * 0.51
    if (side > 0) outerBoot.scale.z = -1
    bootsSub.add(outerBoot)

    const outerBand = new THREE.Mesh(bootBandGeom, gbBoltMat)
    outerBand.position.z = side * 0.532
    bootsSub.add(outerBand)

    sideShaftRotor.add(bootsSub)
    cvBootGroups.push({ group: bootsSub, side })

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

  // Tag gearbox components with subPartId, subPartName, and explodeVector
  tagSubPart(gbShellSubGroup, {
    partId: 'reduction_gearbox',
    partName: 'Single-Speed Reduction Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subPartId: `${idPrefix}_gearbox_casing`,
    subPartName: `${prefix} Ribbed Reduction Gearbox Casing`,
    explodeVector: new THREE.Vector3(-0.08, 0.12, -0.24),
  })
  tagSubPart(gearsSubGroup, {
    partId: 'reduction_gearbox',
    partName: 'Single-Speed Reduction Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subPartId: `${idPrefix}_helical_gearset`,
    subPartName: `${prefix} Multi-Stage Helical Reduction Gearset`,
    explodeVector: new THREE.Vector3(-0.1, 0.04, -0.14),
  })
  tagSubPart(diffSpinGroup, {
    partId: 'reduction_gearbox',
    partName: 'Single-Speed Reduction Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subPartId: `${idPrefix}_differential_housing`,
    subPartName: `${prefix} Differential Housing & Spider Carrier`,
    explodeVector: new THREE.Vector3(0, -0.1, 0),
  })
  tagSubPart(halfShaftsSubGroup, {
    partId: 'reduction_gearbox',
    partName: 'Single-Speed Reduction Gearbox',
    category: 'powertrain_drive',
    subsystem: EDU_SUBSYSTEM,
    subPartId: `${idPrefix}_forged_half_shafts`,
    subPartName: `${prefix} Forged Steel Half-Shafts & Rzeppa Joints`,
    explodeVector: new THREE.Vector3(0, -0.12, 0),
  })
  for (const cb of cvBootGroups) {
    tagSubPart(cb.group, {
      partId: 'reduction_gearbox',
      partName: 'Single-Speed Reduction Gearbox',
      category: 'powertrain_drive',
      subsystem: EDU_SUBSYSTEM,
      subPartId: `${idPrefix}_cv_boots`,
      subPartName: `${prefix} Inner & Outer Pleated CV Boots`,
      explodeVector: new THREE.Vector3(0, -0.05, cb.side * 0.12),
    })
  }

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
  layshaftSpinGroup.userData.spinAxis = 'z'
  layshaftSpinGroup.userData.spinRatio = 3.1
  layshaftSpinGroup.userData.spinDir = 1
  layshaftSpinGroup.userData.spinSource = 'motor'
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
    { obj: layshaftSpinGroup, ratio: 3.1, spinDir: 1, spinSource: 'motor' },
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
    `${prefix} Ribbed Reduction Gearbox Casing`,
  )
  appendSubLocalExplode(gearboxBinding, gbShellSubGroup, new THREE.Vector3(-0.08, 0.12, -0.24))
  appendSubLocalExplode(gearboxBinding, gearsSubGroup, new THREE.Vector3(-0.1, 0.04, -0.14))
  appendSubLocalExplode(gearboxBinding, diffSpinGroup, new THREE.Vector3(0, -0.1, 0))
  appendSubLocalExplode(gearboxBinding, halfShaftsSubGroup, new THREE.Vector3(0, -0.12, 0))
  for (const sp of shaftPivots) {
    appendSubLocalExplode(gearboxBinding, sp.pivot, new THREE.Vector3(0, 0, sp.side * 0.16))
  }
  for (const cb of cvBootGroups) {
    appendSubLocalExplode(gearboxBinding, cb.group, new THREE.Vector3(0, 0.05, cb.side * 0.06))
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
