import * as THREE from 'three'
import { createCoolantFlowMaterial } from '../thermalShader'
import {
  addWireframeOverlay,
  appendSubLocalExplode,
  createInstancedGeometryMesh,
  createPartBinding,
  registerPartGroup,
  tagSubAssembly,
  type InstanceTransform,
} from '../vehicle/geometryUtils'
import { makeGlazingPartMat, makePartMat } from '../vehicle/materials'
import type { PartVisualBinding } from '../vehicle/types'

export interface ThermalAssemblyBuildResult {
  coolingBinding: PartVisualBinding
  hvacBinding: PartVisualBinding
  fanBinding: PartVisualBinding
  coolingLiquidObjects: THREE.Object3D[]
  rearCoolingLoopObjects: THREE.Object3D[]
  coolingBodyMat: THREE.MeshStandardMaterial
  coolantFlowMaterials: THREE.ShaderMaterial[]
  radiatorFanRotors: THREE.Group[]
}

const THERMAL_SUBSYSTEM = 'Thermal Management'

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

function buildLouveredHeatExchangerFins(
  widthX: number,
  heightY: number,
  spanZ: number,
  finCount: number,
  material: THREE.Material,
): THREE.InstancedMesh {
  const finGeom = new THREE.BoxGeometry(widthX, 0.004, spanZ)
  const inst = new THREE.InstancedMesh(finGeom, material, finCount)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < finCount; i++) {
    const y = -heightY * 0.44 + (i / Math.max(finCount - 1, 1)) * heightY * 0.88
    dummy.position.set(0, y, 0)
    // Slight louver pitch for realistic air-deflecting radiator/condenser slats
    dummy.rotation.set(0, 0, 0.22)
    dummy.updateMatrix()
    inst.setMatrixAt(i, dummy.matrix)
  }
  inst.instanceMatrix.needsUpdate = true
  inst.computeBoundingSphere()
  inst.userData.skipPick = true
  return inst
}

function buildCurvedFanBladeGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(0.0, 0.0)
  shape.quadraticCurveTo(0.018, 0.055, 0.008, 0.106)
  shape.lineTo(-0.016, 0.104)
  shape.quadraticCurveTo(-0.008, 0.052, -0.012, 0.0)
  shape.closePath()
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.005,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.001,
    bevelSegments: 1,
  })
  geom.rotateY(Math.PI / 2)
  return geom
}

function addMetallicHoseClamps(
  parent: THREE.Object3D,
  curve: THREE.CatmullRomCurve3,
  radius: number,
  clampMat: THREE.Material,
  screwMat: THREE.Material,
): void {
  const bandGeom = new THREE.CylinderGeometry(radius * 1.28, radius * 1.28, 0.018, 12)
  const wormHousingGeom = new THREE.BoxGeometry(0.011, 0.012, 0.014)
  for (const u of [0.035, 0.5, 0.965]) {
    if (u === 0.5 && curve.getLength() < 0.45) continue
    const pos = curve.getPoint(u)
    const tang = curve.getTangent(u).normalize()
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tang)

    const collar = new THREE.Mesh(bandGeom, clampMat)
    collar.position.copy(pos)
    collar.quaternion.copy(quat)
    collar.userData.skipPick = true
    parent.add(collar)

    const screwBlock = new THREE.Mesh(wormHousingGeom, screwMat)
    screwBlock.position.copy(pos).add(new THREE.Vector3(0, radius * 1.28, 0))
    screwBlock.quaternion.copy(quat)
    screwBlock.userData.skipPick = true
    parent.add(screwBlock)
  }
}

export function buildThermalAssembly(
  root: THREE.Group,
  initialCoolantFlowMaterials: THREE.ShaderMaterial[] = [],
): ThermalAssemblyBuildResult {
  const coolantFlowMaterials: THREE.ShaderMaterial[] = [...initialCoolantFlowMaterials]
  const coolingLiquidObjects: THREE.Object3D[] = []
  const rearCoolingLoopObjects: THREE.Object3D[] = []

  // =========================================================================
  // 1. DUAL-LOOP LIQUID COOLING LOOP (Radiator, Brushless Pump, Chiller, Reservoir, Clamped Hoses)
  // =========================================================================
  const coolingGroup = new THREE.Group()
  root.add(coolingGroup)

  const coolingBodyMat = makePartMat(0x1f3644, 0.68, 0.36, 0x38bdf8, 1.3)
  const radAluMat = makePartMat(0x7c8a9b, 0.9, 0.24, 0x000000, 1.5)
  const chillerPlateMat = makePartMat(0x94a3b8, 0.92, 0.22, 0x38bdf8, 1.55)
  const coldHoseMat = makePartMat(0x0284c7, 0.38, 0.45, 0x38bdf8, 1.1)
  const hotHoseMat = makePartMat(0xd97706, 0.38, 0.45, 0xf59e0b, 1.1)
  const clampRubberMat = makePartMat(0x11151b, 0.15, 0.78)
  const clampSteelMat = makePartMat(0xb8c3d4, 0.94, 0.2, 0x000000, 1.55)
  const reservoirShellMat = makeGlazingPartMat(0xdbeafe, 0.34, 0x38bdf8)
  const glycolFluidMat = makePartMat(0x0ea5e9, 0.25, 0.3, 0x38bdf8, 1.2)

  // 1A. Louvered Front LT Glycol Radiator Core + End Tanks & Tube Headers
  const ltRadiatorSub = new THREE.Group()
  ltRadiatorSub.position.set(1.775, 0.48, 0)
  const ltCoreGeom = new THREE.BoxGeometry(0.036, 0.36, 0.68)
  ltRadiatorSub.add(new THREE.Mesh(ltCoreGeom, coolingBodyMat))
  addWireframeOverlay(ltRadiatorSub, ltCoreGeom, 0x38bdf8, 0.65, 20)

  const ltFins = buildLouveredHeatExchangerFins(0.04, 0.34, 0.64, 22, radAluMat)
  ltRadiatorSub.add(ltFins)

  const vTubeGeom = new THREE.CylinderGeometry(0.005, 0.005, 0.35, 8)
  const vTubeTransforms: InstanceTransform[] = []
  for (let t = -4; t <= 4; t++) {
    vTubeTransforms.push({ position: [0, 0, t * 0.07] })
  }
  const vTubesInst = createInstancedGeometryMesh(vTubeGeom, radAluMat, vTubeTransforms)
  vTubesInst.userData.skipPick = true
  ltRadiatorSub.add(vTubesInst)

  const sideTankGeom = new THREE.BoxGeometry(0.054, 0.38, 0.048)
  const radSpigotGeom = new THREE.CylinderGeometry(0.014, 0.014, 0.036, 12)
  radSpigotGeom.rotateZ(Math.PI / 2)
  for (const tz of [-0.36, 0.36]) {
    const tank = new THREE.Mesh(sideTankGeom, coolingBodyMat)
    tank.position.z = tz
    ltRadiatorSub.add(tank)

    const spigot = new THREE.Mesh(radSpigotGeom, radAluMat)
    spigot.position.set(-0.032, tz > 0 ? 0.1 : -0.12, tz * 0.88)
    ltRadiatorSub.add(spigot)
  }
  coolingGroup.add(ltRadiatorSub)

  // 1B. Brushless Electric Coolant Pump with Volute Housing & Impeller Flange
  const pumpSub = new THREE.Group()
  pumpSub.position.set(1.52, 0.355, 0.24)
  const pumpMotorGeom = new THREE.CylinderGeometry(0.046, 0.046, 0.118, 16)
  pumpMotorGeom.rotateZ(Math.PI / 2)
  pumpSub.add(new THREE.Mesh(pumpMotorGeom, coolingBodyMat))

  const pumpDriverCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.049, 0.049, 0.028, 16).rotateZ(Math.PI / 2),
    clampRubberMat,
  )
  pumpDriverCap.position.x = -0.064
  pumpSub.add(pumpDriverCap)

  const pumpVoluteGeom = new THREE.CylinderGeometry(0.065, 0.058, 0.044, 18)
  pumpVoluteGeom.rotateZ(Math.PI / 2)
  const volute = new THREE.Mesh(pumpVoluteGeom, radAluMat)
  volute.position.x = 0.068
  pumpSub.add(volute)
  addWireframeOverlay(volute, pumpVoluteGeom, 0x38bdf8, 0.55, 20)

  const voluteDischarge = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.046, 12), radAluMat)
  voluteDischarge.position.set(0.068, 0.06, 0.018)
  pumpSub.add(voluteDischarge)

  const voluteSuction = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.04, 12).rotateZ(Math.PI / 2),
    radAluMat,
  )
  voluteSuction.position.set(0.102, 0, 0)
  pumpSub.add(voluteSuction)
  coolingGroup.add(pumpSub)
  coolingLiquidObjects.push(pumpSub)

  // 1C. Plate-Type Battery Chiller Heat Exchanger (11 Stacked Brazed Plates + TXV Manifold)
  const chillerSub = new THREE.Group()
  chillerSub.position.set(1.12, 0.385, 0.27)
  const chillerBlockGeom = new THREE.BoxGeometry(0.145, 0.095, 0.095)
  chillerSub.add(new THREE.Mesh(chillerBlockGeom, chillerPlateMat))
  addWireframeOverlay(chillerSub, chillerBlockGeom, 0x38bdf8, 0.65, 20)

  const stackedPlateGeom = new THREE.BoxGeometry(0.008, 0.104, 0.104)
  for (let p = -5; p <= 5; p++) {
    const plate = new THREE.Mesh(stackedPlateGeom, p % 2 === 0 ? radAluMat : coolingBodyMat)
    plate.position.x = p * 0.012
    plate.userData.skipPick = true
    chillerSub.add(plate)
  }
  const txvBlock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.036, 0.052), chillerPlateMat)
  txvBlock.position.set(-0.04, 0.064, 0.0)
  chillerSub.add(txvBlock)
  coolingGroup.add(chillerSub)
  coolingLiquidObjects.push(chillerSub)

  // 1D. Translucent Coolant Expansion & Degas Reservoir + Weld Seam + Pressure Cap
  const reservoirSub = new THREE.Group()
  reservoirSub.position.set(1.54, 0.66, -0.26)
  const tankOuterGeom = new THREE.CylinderGeometry(0.062, 0.056, 0.11, 18)
  reservoirSub.add(new THREE.Mesh(tankOuterGeom, reservoirShellMat))
  addWireframeOverlay(reservoirSub, tankOuterGeom, 0x93c5fd, 0.45, 22)

  const seamFlange = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.005, 8, 22).rotateX(Math.PI / 2), reservoirShellMat)
  reservoirSub.add(seamFlange)

  const tankFluidGeom = new THREE.CylinderGeometry(0.052, 0.048, 0.062, 16)
  const tankFluid = new THREE.Mesh(tankFluidGeom, glycolFluidMat)
  tankFluid.position.y = -0.018
  reservoirSub.add(tankFluid)

  const capGeom = new THREE.CylinderGeometry(0.026, 0.028, 0.022, 14)
  const cap = new THREE.Mesh(capGeom, clampRubberMat)
  cap.position.y = 0.062
  reservoirSub.add(cap)

  const overflowBarb = new THREE.Mesh(
    new THREE.CylinderGeometry(0.007, 0.007, 0.028, 10).rotateZ(Math.PI / 2),
    radAluMat,
  )
  overflowBarb.position.set(0.068, 0.036, 0)
  reservoirSub.add(overflowBarb)
  coolingGroup.add(reservoirSub)
  coolingLiquidObjects.push(reservoirSub)

  // 1E. Routed Coolant Hoses with Metallic Worm-Gear Clamps
  const coldHosesSub = new THREE.Group()
  const coldRoutes: THREE.Vector3[][] = [
    [
      new THREE.Vector3(1.76, 0.35, 0.28),
      new THREE.Vector3(1.66, 0.35, 0.26),
      new THREE.Vector3(1.54, 0.355, 0.24),
      new THREE.Vector3(1.32, 0.365, 0.27),
      new THREE.Vector3(1.16, 0.38, 0.27),
    ],
    [
      new THREE.Vector3(1.09, 0.35, 0.31),
      new THREE.Vector3(1.06, 0.24, 0.42),
      new THREE.Vector3(1.01, 0.168, 0.46),
    ],
    [
      new THREE.Vector3(1.22, 0.48, -0.22),
      new THREE.Vector3(1.42, 0.56, -0.26),
      new THREE.Vector3(1.54, 0.61, -0.26),
      new THREE.Vector3(1.75, 0.55, -0.32),
    ],
  ]
  for (const pts of coldRoutes) {
    const curve = new THREE.CatmullRomCurve3(pts)
    coldHosesSub.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.012, 10, false), coldHoseMat))
    addMetallicHoseClamps(coldHosesSub, curve, 0.012, clampSteelMat, clampRubberMat)

    const flowMat = createCoolantFlowMaterial('cold')
    const flowMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.017, 10, false), flowMat)
    flowMesh.userData.skipPick = true
    coldHosesSub.add(flowMesh)
    coolantFlowMaterials.push(flowMat)
  }
  coolingGroup.add(coldHosesSub)
  coolingLiquidObjects.push(coldHosesSub)

  const hotHosesSub = new THREE.Group()
  const hotRoutes: THREE.Vector3[][] = [
    [
      new THREE.Vector3(1.32, 0.39, 0.14),
      new THREE.Vector3(1.4, 0.47, 0.15),
      new THREE.Vector3(1.445, 0.564, 0.14),
      new THREE.Vector3(1.58, 0.59, 0.22),
      new THREE.Vector3(1.76, 0.58, 0.31),
    ],
    [
      new THREE.Vector3(1.01, 0.168, -0.46),
      new THREE.Vector3(1.06, 0.28, -0.4),
      new THREE.Vector3(1.16, 0.44, -0.26),
      new THREE.Vector3(1.2, 0.48, -0.22),
    ],
  ]
  for (const pts of hotRoutes) {
    const curve = new THREE.CatmullRomCurve3(pts)
    hotHosesSub.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.012, 10, false), hotHoseMat))
    addMetallicHoseClamps(hotHosesSub, curve, 0.012, clampSteelMat, clampRubberMat)

    const flowMat = createCoolantFlowMaterial('hot')
    const flowMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.017, 10, false), flowMat)
    flowMesh.userData.skipPick = true
    hotHosesSub.add(flowMesh)
    coolantFlowMaterials.push(flowMat)
  }
  coolingGroup.add(hotHosesSub)
  coolingLiquidObjects.push(hotHosesSub)

  // Rear EDU branch loop (dynamically toggled when RWD or AWD rear EDU is active)
  const rearBranchSub = new THREE.Group()
  const rearBranchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.01, 0.26, -0.58),
    new THREE.Vector3(0.0, 0.25, -0.68),
    new THREE.Vector3(-1.05, 0.26, -0.54),
    new THREE.Vector3(-1.26, 0.36, -0.18),
  ])
  rearBranchSub.add(
    new THREE.Mesh(new THREE.TubeGeometry(rearBranchCurve, 34, 0.01, 8, false), coldHoseMat),
  )
  addMetallicHoseClamps(rearBranchSub, rearBranchCurve, 0.01, clampSteelMat, clampRubberMat)
  const rearFlowMat = createCoolantFlowMaterial()
  const rearFlowMesh = new THREE.Mesh(
    new THREE.TubeGeometry(rearBranchCurve, 34, 0.014, 8, false),
    rearFlowMat,
  )
  rearFlowMesh.userData.skipPick = true
  rearBranchSub.add(rearFlowMesh)
  coolantFlowMaterials.push(rearFlowMat)
  rearBranchSub.visible = false
  coolingGroup.add(rearBranchSub)
  rearCoolingLoopObjects.push(rearBranchSub)

  const coolingBinding = createPartBinding(
    'cooling_loop',
    'Thermal Cooling Loop & Chiller',
    'thermal_cabin',
    true,
    new THREE.Vector3(1.52, 0.48, 0.14),
  )
  coolingBinding.solidMaterials.push(
    coolingBodyMat,
    radAluMat,
    chillerPlateMat,
    coldHoseMat,
    hotHoseMat,
    clampRubberMat,
    clampSteelMat,
    reservoirShellMat,
    glycolFluidMat,
  )

  tagSubPart(ltRadiatorSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'lt_front_radiator',
    subPartName: 'Louvered Front LT Radiator & End Tanks',
    explodeVector: new THREE.Vector3(0.32, 0.08, 0.0),
  })
  tagSubPart(pumpSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'electric_coolant_pump',
    subPartName: 'Brushless Electric Coolant Pump & Volute',
    explodeVector: new THREE.Vector3(0.16, 0.12, 0.24),
  })
  tagSubPart(chillerSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'battery_plate_chiller',
    subPartName: 'Plate-Type Battery Chiller Heat Exchanger',
    explodeVector: new THREE.Vector3(0.06, 0.18, 0.26),
  })
  tagSubPart(reservoirSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'coolant_expansion_reservoir',
    subPartName: 'Translucent Coolant Expansion Reservoir',
    explodeVector: new THREE.Vector3(0.12, 0.26, -0.22),
  })
  tagSubPart(coldHosesSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'coolant_hoses_cold',
    subPartName: 'Routed Cold Coolant Hoses & Metallic Clamps',
    explodeVector: new THREE.Vector3(0.06, 0.08, 0.1),
  })
  tagSubPart(hotHosesSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'coolant_hoses_hot',
    subPartName: 'Routed Hot Coolant Hoses & Metallic Clamps',
    explodeVector: new THREE.Vector3(0.06, 0.12, -0.1),
  })
  tagSubPart(rearBranchSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'coolant_hoses_rear_edu',
    subPartName: 'Rear E-Axle Thermal Branch Loop',
    explodeVector: new THREE.Vector3(-0.08, 0.06, -0.16),
  })

  registerPartGroup(
    coolingBinding,
    coolingGroup,
    new THREE.Vector3(0.24, 0.12, 0.0),
    'front_overhang',
    0,
    0,
    THERMAL_SUBSYSTEM,
    'Dual-Loop Liquid Cooling System',
  )
  appendSubLocalExplode(coolingBinding, ltRadiatorSub, new THREE.Vector3(0.32, 0.08, 0.0))
  appendSubLocalExplode(coolingBinding, pumpSub, new THREE.Vector3(0.16, 0.12, 0.24))
  appendSubLocalExplode(coolingBinding, chillerSub, new THREE.Vector3(0.06, 0.18, 0.26))
  appendSubLocalExplode(coolingBinding, reservoirSub, new THREE.Vector3(0.12, 0.26, -0.22))
  appendSubLocalExplode(coolingBinding, coldHosesSub, new THREE.Vector3(0.06, 0.08, 0.1))
  appendSubLocalExplode(coolingBinding, hotHosesSub, new THREE.Vector3(0.06, 0.12, -0.1))
  appendSubLocalExplode(coolingBinding, rearBranchSub, new THREE.Vector3(-0.08, 0.06, -0.16))

  // =========================================================================
  // 2. CABIN HVAC HEAT PUMP + SCROLL COMPRESSOR + MULTI-WAY OCTOVALVE MANIFOLD
  // =========================================================================
  const hvacGroup = new THREE.Group()
  hvacGroup.position.set(1.0, 0.68, -0.32)
  root.add(hvacGroup)

  const hvacMat = makePartMat(0x283546, 0.72, 0.36, 0x38bdf8, 1.3)
  const hvacAluMat = makePartMat(0x748499, 0.9, 0.24, 0x000000, 1.45)
  const hvacBrassMat = makePartMat(0xd48c28, 0.88, 0.26, 0xf59e0b, 1.4)

  const hvacPlenumSub = new THREE.Group()
  const hvacBoxGeom = new THREE.BoxGeometry(0.24, 0.15, 0.22)
  hvacPlenumSub.add(new THREE.Mesh(hvacBoxGeom, hvacMat))
  addWireframeOverlay(hvacPlenumSub, hvacBoxGeom, 0x64748b, 0.55, 20)
  const ductCollar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.14), hvacAluMat)
  ductCollar.position.set(-0.135, 0.02, 0)
  hvacPlenumSub.add(ductCollar)
  hvacGroup.add(hvacPlenumSub)

  // HV Scroll Compressor cylinder under HVAC plenum
  const compSubGroup = new THREE.Group()
  compSubGroup.position.set(-0.02, -0.1, 0.04)
  const compGeom = new THREE.CylinderGeometry(0.056, 0.056, 0.165, 18)
  compGeom.rotateZ(Math.PI / 2)
  compSubGroup.add(new THREE.Mesh(compGeom, hvacAluMat))
  addWireframeOverlay(compSubGroup, compGeom, 0x94a3b8, 0.45, 22)
  const compCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.052, 0.032, 16).rotateZ(Math.PI / 2),
    hvacMat,
  )
  compCap.position.x = -0.09
  compSubGroup.add(compCap)
  hvacGroup.add(compSubGroup)

  // Multi-Way Octovalve Distribution Manifold (8-port dual-tier manifold + rotary stepper turret)
  const valveSubGroup = new THREE.Group()
  valveSubGroup.position.set(0.2, -0.2, 0.1)
  const octoBodyGeom = new THREE.CylinderGeometry(0.046, 0.046, 0.058, 8)
  valveSubGroup.add(new THREE.Mesh(octoBodyGeom, hvacBrassMat))
  addWireframeOverlay(valveSubGroup, octoBodyGeom, 0xf59e0b, 0.5, 20)

  const actuatorTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.046, 16), hvacMat)
  actuatorTurret.position.y = 0.048
  valveSubGroup.add(actuatorTurret)

  const portNippleGeom = new THREE.CylinderGeometry(0.01, 0.01, 0.032, 10)
  portNippleGeom.rotateZ(Math.PI / 2)
  for (let p = 0; p < 8; p++) {
    const ang = (p / 4) * Math.PI * 0.5 + (p >= 4 ? Math.PI / 4 : 0)
    const yTier = p < 4 ? -0.014 : 0.014
    const port = new THREE.Mesh(portNippleGeom, hvacAluMat)
    port.position.set(Math.cos(ang) * 0.05, yTier, Math.sin(ang) * 0.05)
    port.rotation.y = -ang
    valveSubGroup.add(port)
  }
  hvacGroup.add(valveSubGroup)

  const hvacBinding = createPartBinding(
    'hvac_heat_pump',
    'Cabin HVAC Heat Pump',
    'thermal_cabin',
    true,
    hvacGroup.position.clone(),
  )
  hvacBinding.solidMaterials.push(hvacMat, hvacAluMat, hvacBrassMat)

  tagSubPart(hvacPlenumSub, {
    partId: 'hvac_heat_pump',
    partName: 'Cabin HVAC Heat Pump',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'hvac_plenum_core',
    subPartName: 'Cabin HVAC Airbox & Ceramic PTC Core',
    explodeVector: new THREE.Vector3(0.06, 0.32, -0.36),
  })
  tagSubPart(compSubGroup, {
    partId: 'hvac_heat_pump',
    partName: 'Cabin HVAC Heat Pump',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'hvac_scroll_compressor',
    subPartName: 'HV Electric Scroll Compressor',
    explodeVector: new THREE.Vector3(0.0, -0.1, 0.12),
  })
  tagSubPart(valveSubGroup, {
    partId: 'hvac_heat_pump',
    partName: 'Cabin HVAC Heat Pump',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'octovalve_manifold',
    subPartName: 'Multi-Way Octovalve Distribution Manifold',
    explodeVector: new THREE.Vector3(0.14, 0.1, 0.16),
  })

  registerPartGroup(
    hvacBinding,
    hvacGroup,
    new THREE.Vector3(0.06, 0.32, -0.36),
    'bulkhead',
    0,
    0,
    THERMAL_SUBSYSTEM,
    'Cabin HVAC Airbox & Ceramic PTC Core',
  )
  appendSubLocalExplode(hvacBinding, compSubGroup, new THREE.Vector3(0.0, -0.1, 0.12))
  appendSubLocalExplode(hvacBinding, valveSubGroup, new THREE.Vector3(0.14, 0.1, 0.16))

  // =========================================================================
  // 3. LOUVERED AC CONDENSER CORE + DUAL ELECTRIC FAN SHROUDS & CURVED BLADES
  // =========================================================================
  const fanGroup = new THREE.Group()
  fanGroup.position.set(1.7, 0.48, 0.0)
  root.add(fanGroup)

  const fanShroudMat = makePartMat(0x1b222c, 0.64, 0.42)
  const fanBladeMat = makePartMat(0x38bdf8, 0.55, 0.34, 0x38bdf8)
  const condenserMat = makePartMat(0x64748b, 0.88, 0.25, 0x000000, 1.45)

  // Front AC Subcooler Condenser Core + Louvered Fin Array + Headers
  const condenserSubGroup = new THREE.Group()
  condenserSubGroup.position.set(0.135, 0, 0)
  const condGeom = new THREE.BoxGeometry(0.026, 0.35, 0.68)
  condenserSubGroup.add(new THREE.Mesh(condGeom, condenserMat))
  addWireframeOverlay(condenserSubGroup, condGeom, 0x94a3b8, 0.58, 20)
  const condFins = buildLouveredHeatExchangerFins(0.03, 0.33, 0.64, 24, condenserMat)
  condenserSubGroup.add(condFins)
  const condHeaderGeom = new THREE.CylinderGeometry(0.018, 0.018, 0.37, 14)
  for (const cz of [-0.355, 0.355]) {
    const hdr = new THREE.Mesh(condHeaderGeom, condenserMat)
    hdr.position.z = cz
    condenserSubGroup.add(hdr)
  }
  fanGroup.add(condenserSubGroup)

  const shroudSubGroup = new THREE.Group()
  const shroudFrameGeom = new THREE.BoxGeometry(0.025, 0.36, 0.72)
  shroudSubGroup.add(new THREE.Mesh(shroudFrameGeom, fanShroudMat))
  addWireframeOverlay(shroudSubGroup, shroudFrameGeom, 0x475569, 0.5, 20)

  const shroudRingGeom = new THREE.TorusGeometry(0.145, 0.012, 10, 26)
  shroudRingGeom.rotateY(Math.PI / 2)
  const fanHubGeom = new THREE.CylinderGeometry(0.036, 0.036, 0.028, 16)
  fanHubGeom.rotateZ(Math.PI / 2)
  const bladeGeom = buildCurvedFanBladeGeometry()
  const outerBladeRingGeom = new THREE.TorusGeometry(0.13, 0.004, 8, 24)
  outerBladeRingGeom.rotateY(Math.PI / 2)

  const radiatorFanRotors: THREE.Group[] = []
  for (const zCenter of [-0.18, 0.18]) {
    const ring = new THREE.Mesh(shroudRingGeom, fanShroudMat)
    ring.position.set(-0.012, 0, zCenter)
    shroudSubGroup.add(ring)

    // 4 radial stator support struts behind each shroud ring
    for (let s = 0; s < 4; s++) {
      const sAng = (s / 4) * Math.PI * 2 + Math.PI / 4
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.27, 0.012), fanShroudMat)
      strut.position.set(0.008, 0, zCenter)
      strut.rotation.x = sAng
      shroudSubGroup.add(strut)
    }

    const rotor = new THREE.Group()
    rotor.position.set(-0.016, 0, zCenter)
    rotor.userData.spinAxis = 'x'
    rotor.userData.spinRatio = 1.0
    rotor.userData.spinSource = 'fan'
    rotor.add(new THREE.Mesh(fanHubGeom, fanShroudMat))
    rotor.add(new THREE.Mesh(outerBladeRingGeom, fanBladeMat))

    for (let b = 0; b < 7; b++) {
      const ang = (b * Math.PI * 2) / 7
      const blade = new THREE.Mesh(bladeGeom, fanBladeMat)
      blade.position.set(0, Math.cos(ang) * 0.026, Math.sin(ang) * 0.026)
      blade.rotation.x = ang
      blade.rotation.y = 0.36
      blade.userData.skipPick = true
      rotor.add(blade)
    }
    shroudSubGroup.add(rotor)
    radiatorFanRotors.push(rotor)
  }
  fanGroup.add(shroudSubGroup)

  const fanBinding = createPartBinding(
    'radiator_fan_module',
    'Front Condenser & Cooling Fan',
    'thermal_cabin',
    false,
    fanGroup.position.clone(),
  )
  fanBinding.solidMaterials.push(fanShroudMat, fanBladeMat, condenserMat)

  tagSubPart(condenserSubGroup, {
    partId: 'radiator_fan_module',
    partName: 'Front Condenser & Cooling Fan',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'ac_condenser_core',
    subPartName: 'Louvered AC Condenser Core & Headers',
    explodeVector: new THREE.Vector3(0.22, 0.04, 0),
  })
  tagSubPart(shroudSubGroup, {
    partId: 'radiator_fan_module',
    partName: 'Front Condenser & Cooling Fan',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'dual_electric_fans',
    subPartName: 'Dual Electric Fan Shrouds & Curved Blades',
    explodeVector: new THREE.Vector3(-0.06, 0.08, 0),
  })

  registerPartGroup(
    fanBinding,
    fanGroup,
    new THREE.Vector3(0.24, 0.14, 0.0),
    'front_overhang',
    0,
    0,
    THERMAL_SUBSYSTEM,
    'Dual Electric Fan Shrouds & Curved Blades',
  )
  appendSubLocalExplode(fanBinding, condenserSubGroup, new THREE.Vector3(0.22, 0.04, 0))
  appendSubLocalExplode(fanBinding, shroudSubGroup, new THREE.Vector3(-0.06, 0.08, 0))
  for (const r of radiatorFanRotors) {
    appendSubLocalExplode(fanBinding, r, new THREE.Vector3(-0.14, 0, 0))
  }

  return {
    coolingBinding,
    hvacBinding,
    fanBinding,
    coolingLiquidObjects,
    rearCoolingLoopObjects,
    coolingBodyMat,
    coolantFlowMaterials,
    radiatorFanRotors,
  }
}
