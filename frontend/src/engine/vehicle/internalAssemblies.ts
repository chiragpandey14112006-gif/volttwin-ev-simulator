import * as THREE from 'three'
import type { DesignPartId } from '../../types/telemetry'
import { buildBatteryAssembly } from '../parts/batteryAssembly'
import { buildBrakesAndWheelsAssembly } from '../parts/brakesAndWheels'
import { buildChassisAndSuspensionAssembly } from '../parts/chassisSuspension'
import { buildDrivetrainAssembly } from '../parts/drivetrainAssembly'
import { buildPowerElectronicsAssembly } from '../parts/powerElectronics'
import { buildThermalAssembly } from '../parts/thermalAssembly'
import { createEnergyFlowMaterial } from '../thermalShader'
import {
  addWireframeOverlay,
  createInstancedGeometryMesh,
  createPartBinding,
  registerPartGroup,
  tagSubAssembly,
  type InstanceTransform,
} from './geometryUtils'
import { makePartMat } from './materials'
import { type PartVisualBinding, type SpecVisualHooks } from './types'

export interface InternalAssembliesResult {
  moduleMeshes: THREE.Mesh[]
  moduleMaterials: THREE.ShaderMaterial[]
  moduleHighlightEdges: THREE.LineSegments[]
  wheelSpinGroups: THREE.Group[]
  energyFlowMaterials: THREE.ShaderMaterial[]
  parts: Record<DesignPartId, PartVisualBinding>
  pickableMeshes: THREE.Mesh[]
  specHooks: SpecVisualHooks
}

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

export function buildInternalVehicleAssemblies(root: THREE.Group): InternalAssembliesResult {
  // =========================================================================
  // MODULAR HIGH-DETAIL EV HARDWARE ASSEMBLIES
  // =========================================================================
  const batteryBuild = buildBatteryAssembly(root)
  const peBuild = buildPowerElectronicsAssembly(root)
  const eduBuild = buildDrivetrainAssembly(root)
  const chassisBuild = buildChassisAndSuspensionAssembly(root)
  const brakesWheelsBuild = buildBrakesAndWheelsAssembly(root)

  const {
    batteryBinding,
    bmsBinding,
    coldPlateBinding,
    moduleMeshes,
    moduleMaterials,
    moduleHighlightEdges,
    batteryRailMat,
    bmsLedMat,
    coldPlateFlowMaterials,
  } = batteryBuild

  const thermalBuild = buildThermalAssembly(root, coldPlateFlowMaterials)

  const {
    invBinding,
    obcBinding,
    dcdcBinding,
    pduBinding,
    busbarBinding,
    inverterBodyMat,
    energyFlowMaterials,
  } = peBuild

  const {
    motorBinding,
    gearboxBinding,
    frontEduGroup,
    rearEduGroup,
    frontGearboxGroup,
    rearGearboxGroup,
    eduSpinBindings: eduCoreSpinBindings,
    halfShafts,
  } = eduBuild

  const {
    cageBinding,
    strutBinding,
    epsBinding,
    strutSpringMat,
    strutDynamicGroups,
    frontSubframe,
    rearSubframe,
    swayBarFront,
    swayBarRear,
    steeringRackGroup,
    steeringRackBody,
    corners,
  } = chassisBuild

  const {
    brakeBinding,
    wheelBinding,
    brakeRotorMat,
    brakeCaliperMat,
    tireMat,
    alloyMat,
    wheelAccentMat,
    wheelSpinGroups,
    rotorSpinBindings,
  } = brakesWheelsBuild

  const eduSpinBindings = [...eduCoreSpinBindings, ...rotorSpinBindings]

  const {
    coolingBinding,
    hvacBinding,
    fanBinding,
    coolingLiquidObjects,
    rearCoolingLoopObjects,
    coolingBodyMat,
    coolantFlowMaterials,
    radiatorFanRotors,
  } = thermalBuild

  // =========================================================================
  // CALIBRATED AUXILIARY & ADAS HARDWARE MODULES (ALIGNED ACROSS ALL 6 ARCHETYPES)
  // =========================================================================

  // 13. CCS2 DC / Type-2 AC Charge Inlet (Front bay socket + docked EVSE flow harness)
  // Seated at (1.92, 0.56, 0.32) so low wedge noses (Fastback Sedan) & short noses (Micro EV) stay flush
  const ccs2Group = new THREE.Group()
  ccs2Group.position.set(1.92, 0.56, 0.32)
  root.add(ccs2Group)
  const ccs2HousingMat = makePartMat(0x1f2733, 0.72, 0.36, 0x000000, 1.2)
  const ccs2PinMat = makePartMat(0xd4761c, 0.94, 0.18, 0xf59e0b, 1.55)
  const ccs2LedMat = makePartMat(0x38bdf8, 0.25, 0.22, 0x38bdf8)
  ccs2LedMat.emissiveIntensity = 0.72

  const ccs2BodyGeom = new THREE.BoxGeometry(0.11, 0.145, 0.115)
  ccs2Group.add(new THREE.Mesh(ccs2BodyGeom, ccs2HousingMat))
  addWireframeOverlay(ccs2Group, ccs2BodyGeom, 0x38bdf8, 0.6, 20)

  const ccs2RingGeom = new THREE.TorusGeometry(0.046, 0.006, 10, 24)
  ccs2RingGeom.rotateY(Math.PI / 2)
  const ccs2Ring = new THREE.Mesh(ccs2RingGeom, ccs2LedMat)
  ccs2Ring.position.set(0.056, 0.015, 0)
  ccs2Group.add(ccs2Ring)

  const acPinGeom = new THREE.CylinderGeometry(0.006, 0.006, 0.025, 10)
  acPinGeom.rotateZ(Math.PI / 2)
  for (const [py, pz] of [
    [0.035, -0.015],
    [0.035, 0.015],
    [0.012, 0],
    [-0.034, -0.016],
    [-0.034, 0.016],
  ] as const) {
    const pin = new THREE.Mesh(acPinGeom, ccs2PinMat)
    pin.position.set(0.055, py, pz)
    ccs2Group.add(pin)
  }

  // Routed cleanly inside front bay toward PDU feeder corridor without intruding into bulkhead
  const ccs2CableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.04, -0.025, 0.0),
    new THREE.Vector3(-0.22, -0.08, 0.08),
    new THREE.Vector3(-0.48, -0.14, 0.06),
    new THREE.Vector3(-0.74, -0.08, -0.16),
  ])
  ccs2Group.add(new THREE.Mesh(new THREE.TubeGeometry(ccs2CableCurve, 20, 0.011, 8, false), ccs2PinMat))
  const ccs2InternalFlowMat = createEnergyFlowMaterial()
  ccs2InternalFlowMat.uniforms.uIsRegen.value = 1.0
  const ccs2InternalFlowMesh = new THREE.Mesh(
    new THREE.TubeGeometry(ccs2CableCurve, 28, 0.017, 10, false),
    ccs2InternalFlowMat,
  )
  ccs2InternalFlowMesh.userData.skipPick = true
  ccs2InternalFlowMesh.userData.preserveVisibility = true
  ccs2InternalFlowMesh.visible = false
  ccs2Group.add(ccs2InternalFlowMesh)

  // External EVSE charging pedestal + plugged CCS2 connector gun aligned to (1.92, 0.56, 0.32)
  const chargeStationGroup = new THREE.Group()
  chargeStationGroup.visible = false
  root.add(chargeStationGroup)

  const chargingFlowMaterials: THREE.ShaderMaterial[] = [ccs2InternalFlowMat]
  const stationBodyMat = new THREE.MeshStandardMaterial({
    color: 0x171c24,
    roughness: 0.55,
    metalness: 0.45,
  })
  const stationPlinthMat = new THREE.MeshStandardMaterial({
    color: 0x0f141b,
    roughness: 0.72,
    metalness: 0.35,
  })
  const stationStatusLedMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x10b981,
    emissiveIntensity: 0.85,
    roughness: 0.3,
    metalness: 0.1,
  })

  const pedestalGroup = new THREE.Group()
  pedestalGroup.position.set(2.58, 0.0, 1.02)
  pedestalGroup.rotation.y = -0.35
  chargeStationGroup.add(pedestalGroup)

  const plinthMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.34), stationPlinthMat)
  plinthMesh.position.set(0, 0.04, 0)
  pedestalGroup.add(plinthMesh)

  const towerGeom = new THREE.BoxGeometry(0.28, 1.32, 0.22)
  const towerMesh = new THREE.Mesh(towerGeom, stationBodyMat)
  towerMesh.position.set(0, 0.74, 0)
  pedestalGroup.add(towerMesh)
  addWireframeOverlay(pedestalGroup, towerGeom, 0x38bdf8, 0.36, 18).position.set(0, 0.74, 0)

  const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.02), stationPlinthMat)
  screenBezel.position.set(-0.02, 1.08, -0.115)
  pedestalGroup.add(screenBezel)

  const statusLedBar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.028, 0.022), stationStatusLedMat)
  statusLedBar.position.set(-0.02, 1.28, -0.115)
  pedestalGroup.add(statusLedBar)

  const chargeGunGroup = new THREE.Group()
  chargeStationGroup.add(chargeGunGroup)

  const ccs2GunNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.11, 14), stationBodyMat)
  ccs2GunNozzle.rotation.z = Math.PI / 2
  ccs2GunNozzle.position.set(2.02, 0.575, 0.32)
  chargeGunGroup.add(ccs2GunNozzle)

  const ccs2GunGrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.078, 0.056), stationBodyMat)
  ccs2GunGrip.position.set(2.12, 0.568, 0.32)
  chargeGunGroup.add(ccs2GunGrip)

  const ccs2GunBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.12, 10), stationPlinthMat)
  ccs2GunBoot.rotation.z = Math.PI / 2 - 0.18
  ccs2GunBoot.position.set(2.22, 0.545, 0.335)
  chargeGunGroup.add(ccs2GunBoot)

  const stationCordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(2.47, 0.92, 0.95),
    new THREE.Vector3(2.42, 0.42, 0.84),
    new THREE.Vector3(2.38, 0.12, 0.62),
    new THREE.Vector3(2.32, 0.34, 0.44),
    new THREE.Vector3(2.2, 0.535, 0.335),
  ])
  const cordOuterMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.72,
    metalness: 0.18,
  })
  chargeStationGroup.add(new THREE.Mesh(new THREE.TubeGeometry(stationCordCurve, 34, 0.017, 10, false), cordOuterMat))
  const cordFlowMat = createEnergyFlowMaterial()
  cordFlowMat.uniforms.uIsRegen.value = 1.0
  chargingFlowMaterials.push(cordFlowMat)
  chargeStationGroup.add(new THREE.Mesh(new THREE.TubeGeometry(stationCordCurve, 40, 0.025, 10, false), cordFlowMat))

  const ccs2Binding = createPartBinding(
    'ccs2_charge_port',
    'CCS2 DC / Type-2 AC Charge Inlet',
    'energy_charging',
    false,
    ccs2Group.position.clone(),
  )
  ccs2Binding.solidMaterials.push(ccs2HousingMat, ccs2PinMat)
  tagSubPart(ccs2Group, {
    partId: 'ccs2_charge_port',
    partName: 'CCS2 DC / Type-2 AC Charge Inlet',
    category: 'energy_charging',
    subsystem: 'Battery & HV Pack',
    subPartId: 'ccs2_inlet_socket',
    subPartName: 'CCS2 DC / Type-2 AC Inlet Socket & Cable',
    explodeVector: new THREE.Vector3(0.32, 0.18, 0.18),
  })
  registerPartGroup(ccs2Binding, ccs2Group, new THREE.Vector3(0.32, 0.18, 0.18), 'front_overhang')

  // 15. Vehicle Control Unit (Shielded aluminum ECU tucked inside bulkhead below cowl)
  const vcuGroup = new THREE.Group()
  vcuGroup.position.set(0.76, 0.82, 0.08)
  root.add(vcuGroup)
  const vcuMat = makePartMat(0x3b4758, 0.82, 0.28, 0x38bdf8)
  const vcuPlugMat = makePartMat(0x161b22, 0.55, 0.45)

  const vcuBoxGeom = new THREE.BoxGeometry(0.18, 0.055, 0.22)
  vcuGroup.add(new THREE.Mesh(vcuBoxGeom, vcuMat))
  addWireframeOverlay(vcuGroup, vcuBoxGeom, 0x38bdf8, 0.65, 20)
  const vcuFinGeom = new THREE.BoxGeometry(0.16, 0.012, 0.014)
  const vcuFinTransforms: InstanceTransform[] = []
  for (let f = -3; f <= 3; f++) {
    vcuFinTransforms.push({ position: [0, 0.032, f * 0.026] })
  }
  const vcuFinsInst = createInstancedGeometryMesh(vcuFinGeom, vcuMat, vcuFinTransforms)
  vcuFinsInst.userData.skipPick = true
  vcuGroup.add(vcuFinsInst)
  const vcuPlugGeom = new THREE.BoxGeometry(0.035, 0.03, 0.06)
  for (const zOff of [-0.06, 0.06]) {
    const plug = new THREE.Mesh(vcuPlugGeom, vcuPlugMat)
    plug.position.set(0.095, -0.005, zOff)
    vcuGroup.add(plug)
  }
  const vcuBinding = createPartBinding(
    'vcu_controller',
    'Vehicle Control Unit (VCU)',
    'power_electronics',
    false,
    vcuGroup.position.clone(),
  )
  vcuBinding.solidMaterials.push(vcuMat, vcuPlugMat)
  tagSubPart(vcuGroup, {
    partId: 'vcu_controller',
    partName: 'Vehicle Control Unit (VCU)',
    category: 'power_electronics',
    subsystem: 'Power Electronics',
    subPartId: 'vcu_ecu_module',
    subPartName: 'Shielded Vehicle Control Unit ECU',
    explodeVector: new THREE.Vector3(-0.08, 0.36, 0.06),
  })
  registerPartGroup(vcuBinding, vcuGroup, new THREE.Vector3(-0.08, 0.36, 0.06), 'bulkhead')

  // 17. 12V Auxiliary Battery (Front-left bay cleared of shock tower, gearbox, and wedge hood)
  const aux12vGroup = new THREE.Group()
  aux12vGroup.position.set(1.52, 0.56, -0.34)
  root.add(aux12vGroup)
  const auxCaseMat = makePartMat(0x181e26, 0.45, 0.55)
  const auxPosMat = makePartMat(0xdc2626, 0.55, 0.35, 0xef4444)
  const auxNegMat = makePartMat(0x94a3b8, 0.85, 0.25)

  const auxBoxGeom = new THREE.BoxGeometry(0.2, 0.15, 0.15)
  aux12vGroup.add(new THREE.Mesh(auxBoxGeom, auxCaseMat))
  addWireframeOverlay(aux12vGroup, auxBoxGeom, 0x64748b, 0.55, 20)
  const auxTopGeom = new THREE.BoxGeometry(0.206, 0.018, 0.156)
  const auxTop = new THREE.Mesh(auxTopGeom, auxCaseMat)
  auxTop.position.y = 0.072
  aux12vGroup.add(auxTop)
  const postGeom = new THREE.CylinderGeometry(0.012, 0.012, 0.032, 12)
  const posPost = new THREE.Mesh(postGeom, auxPosMat)
  posPost.position.set(0.055, 0.094, 0.042)
  aux12vGroup.add(posPost)
  const negPost = new THREE.Mesh(postGeom, auxNegMat)
  negPost.position.set(-0.055, 0.094, -0.042)
  aux12vGroup.add(negPost)
  const aux12vBinding = createPartBinding(
    'aux_12v_battery',
    '12V Auxiliary Battery',
    'power_electronics',
    false,
    aux12vGroup.position.clone(),
  )
  aux12vBinding.solidMaterials.push(auxCaseMat, auxPosMat, auxNegMat)
  tagSubPart(aux12vGroup, {
    partId: 'aux_12v_battery',
    partName: '12V Auxiliary Battery',
    category: 'power_electronics',
    subsystem: 'Power Electronics',
    subPartId: 'aux_12v_battery_unit',
    subPartName: '12V AGM Auxiliary Battery & Terminals',
    explodeVector: new THREE.Vector3(0.14, 0.3, -0.26),
  })
  registerPartGroup(aux12vBinding, aux12vGroup, new THREE.Vector3(0.14, 0.3, -0.26), 'front_overhang')

  // 20. ABS / EBD / ESC Hydraulic Modulator Block (Cleared of PDU, Inverter, and DC-DC)
  const espGroup = new THREE.Group()
  espGroup.position.set(0.96, 0.71, 0.34)
  root.add(espGroup)
  const espBlockMat = makePartMat(0x64748b, 0.86, 0.26, 0x38bdf8)
  const espMotorMat = makePartMat(0x1f2733, 0.65, 0.42)

  const espBlockGeom = new THREE.BoxGeometry(0.125, 0.105, 0.125)
  espGroup.add(new THREE.Mesh(espBlockGeom, espBlockMat))
  addWireframeOverlay(espGroup, espBlockGeom, 0x94a3b8, 0.6, 20)
  const espDrumGeom = new THREE.CylinderGeometry(0.04, 0.04, 0.078, 16)
  espDrumGeom.rotateZ(Math.PI / 2)
  const espDrum = new THREE.Mesh(espDrumGeom, espMotorMat)
  espDrum.position.set(-0.09, -0.01, 0)
  espGroup.add(espDrum)
  const lineStubGeom = new THREE.CylinderGeometry(0.005, 0.005, 0.04, 8)
  for (const [lx, lz] of [
    [-0.03, -0.035],
    [-0.03, 0.035],
    [0.03, -0.035],
    [0.03, 0.035],
  ] as const) {
    const stub = new THREE.Mesh(lineStubGeom, espBlockMat)
    stub.position.set(lx, 0.068, lz)
    stub.userData.skipPick = true
    espGroup.add(stub)
  }
  const espBinding = createPartBinding(
    'abs_esp_module',
    'ABS / EBD / ESC Modulator',
    'chassis_brakes',
    false,
    espGroup.position.clone(),
  )
  espBinding.solidMaterials.push(espBlockMat, espMotorMat)
  tagSubPart(espGroup, {
    partId: 'abs_esp_module',
    partName: 'ABS / EBD / ESC Modulator',
    category: 'chassis_brakes',
    subsystem: 'Chassis/Suspension/Brakes',
    subPartId: 'abs_esp_modulator',
    subPartName: 'ABS / EBD / ESC Hydraulic Modulator Block',
    explodeVector: new THREE.Vector3(0.0, 0.3, 0.28),
  })
  registerPartGroup(espBinding, espGroup, new THREE.Vector3(0.0, 0.3, 0.28), 'bulkhead')

  // 22. Underbody IP67 Battery Armor Skid Plate (Tapered corners clear narrow Micro EV front tires)
  const skidGroup = new THREE.Group()
  skidGroup.position.set(0, 0.145, 0)
  root.add(skidGroup)
  const skidMat = makePartMat(0x1f2732, 0.68, 0.45, 0x38bdf8)
  const skidRibMat = makePartMat(0x334155, 0.75, 0.38)

  const skidPlateGeom = new THREE.BoxGeometry(2.04, 0.014, 1.18)
  skidGroup.add(new THREE.Mesh(skidPlateGeom, skidMat))
  addWireframeOverlay(skidGroup, skidPlateGeom, 0x475569, 0.62, 20)
  const skidRibGeom = new THREE.BoxGeometry(1.96, 0.008, 0.036)
  const skidRibTransforms: InstanceTransform[] = [-0.44, -0.22, 0.0, 0.22, 0.44].map((zOff) => ({
    position: [0, -0.01, zOff],
  }))
  const skidRibsInst = createInstancedGeometryMesh(skidRibGeom, skidRibMat, skidRibTransforms)
  skidRibsInst.userData.skipPick = true
  skidGroup.add(skidRibsInst)
  const frontLipGeom = new THREE.BoxGeometry(0.13, 0.014, 1.06)
  const frontLip = new THREE.Mesh(frontLipGeom, skidMat)
  frontLip.position.set(1.06, 0.02, 0)
  frontLip.rotation.z = 0.34
  skidGroup.add(frontLip)

  const skidBinding = createPartBinding(
    'underbody_skid_plate',
    'IP67 Underbody Skid Plate',
    'body_safety',
    false,
    skidGroup.position.clone(),
  )
  skidBinding.solidMaterials.push(skidMat, skidRibMat)
  tagSubPart(skidGroup, {
    partId: 'underbody_skid_plate',
    partName: 'IP67 Underbody Skid Plate',
    category: 'body_safety',
    subsystem: 'Body/Aero/ADAS',
    subPartId: 'underbody_armor_skid',
    subPartName: 'IP67 Underbody Battery Armor Skid Plate',
    explodeVector: new THREE.Vector3(0, -0.46, 0),
  })
  registerPartGroup(skidBinding, skidGroup, new THREE.Vector3(0, -0.46, 0), 'floor_pack')

  // 24. Level 2 ADAS + Connected TCU Suite (Calibrated for all 6 archetype noses, windshields, roofs)
  const adasMat = makePartMat(0x1b2430, 0.7, 0.32, 0x38bdf8)
  const adasLensMat = makePartMat(0x38bdf8, 0.45, 0.2, 0x38bdf8)

  const adasRadarGroup = new THREE.Group()
  adasRadarGroup.position.set(1.98, 0.42, 0.0)
  const radarGeom = new THREE.BoxGeometry(0.055, 0.095, 0.18)
  const radarMesh = new THREE.Mesh(radarGeom, adasMat)
  adasRadarGroup.add(radarMesh)
  addWireframeOverlay(radarMesh, radarGeom, 0x38bdf8, 0.65, 20)
  root.add(adasRadarGroup)

  const adasCamGroup = new THREE.Group()
  adasCamGroup.position.set(0.44, 1.38, 0.0)
  const camHousingGeom = new THREE.BoxGeometry(0.11, 0.052, 0.14)
  adasCamGroup.add(new THREE.Mesh(camHousingGeom, adasMat))
  const lensGeom = new THREE.CylinderGeometry(0.014, 0.014, 0.02, 12)
  lensGeom.rotateZ(Math.PI / 2)
  const lensMesh = new THREE.Mesh(lensGeom, adasLensMat)
  lensMesh.position.set(0.06, 0.0, 0.0)
  adasCamGroup.add(lensMesh)
  root.add(adasCamGroup)

  const adasFinGroup = new THREE.Group()
  adasFinGroup.position.set(-0.92, 1.54, 0.0)
  const sharkFinShape = new THREE.Shape()
  sharkFinShape.moveTo(0.09, 0.0)
  sharkFinShape.lineTo(-0.08, 0.0)
  sharkFinShape.lineTo(-0.09, 0.075)
  sharkFinShape.quadraticCurveTo(-0.02, 0.07, 0.09, 0.0)
  const sharkFinGeom = new THREE.ExtrudeGeometry(sharkFinShape, {
    depth: 0.028,
    bevelEnabled: false,
  })
  sharkFinGeom.translate(0, 0, -0.014)
  const sharkFinMesh = new THREE.Mesh(sharkFinGeom, adasMat)
  adasFinGroup.add(sharkFinMesh)
  addWireframeOverlay(sharkFinMesh, sharkFinGeom, 0x38bdf8, 0.55, 20)
  root.add(adasFinGroup)

  const adasBinding = createPartBinding(
    'adas_tcu_suite',
    'ADAS Radar, Camera & TCU',
    'body_safety',
    false,
    new THREE.Vector3(0.44, 1.38, 0.0),
  )
  adasBinding.solidMaterials.push(adasMat, adasLensMat)
  tagSubPart(adasRadarGroup, {
    partId: 'adas_tcu_suite',
    partName: 'ADAS Radar, Camera & TCU',
    category: 'body_safety',
    subsystem: 'Body/Aero/ADAS',
    subPartId: 'adas_front_radar',
    subPartName: 'Front Millimeter-Wave ADAS Radar',
    explodeVector: new THREE.Vector3(0.32, 0.04, 0.0),
  })
  tagSubPart(adasCamGroup, {
    partId: 'adas_tcu_suite',
    partName: 'ADAS Radar, Camera & TCU',
    category: 'body_safety',
    subsystem: 'Body/Aero/ADAS',
    subPartId: 'adas_windshield_camera',
    subPartName: 'Trifocal Windshield ADAS Camera',
    explodeVector: new THREE.Vector3(0.0, 0.42, 0.0),
  })
  tagSubPart(adasFinGroup, {
    partId: 'adas_tcu_suite',
    partName: 'ADAS Radar, Camera & TCU',
    category: 'body_safety',
    subsystem: 'Body/Aero/ADAS',
    subPartId: 'adas_sharkfin_tcu',
    subPartName: 'Roof 5G/GNSS Shark-Fin TCU Antenna',
    explodeVector: new THREE.Vector3(-0.08, 0.54, 0.0),
  })
  registerPartGroup(adasBinding, adasRadarGroup, new THREE.Vector3(0.32, 0.04, 0.0), 'front_overhang')
  registerPartGroup(adasBinding, adasCamGroup, new THREE.Vector3(0.0, 0.42, 0.0), 'roof_mount')
  registerPartGroup(adasBinding, adasFinGroup, new THREE.Vector3(-0.08, 0.54, 0.0), 'roof_mount')

  const parts: Record<DesignPartId, PartVisualBinding> = {
    battery_pack: batteryBinding,
    bms_controller: bmsBinding,
    obc_charger: obcBinding,
    ccs2_charge_port: ccs2Binding,
    pmsm_motor: motorBinding,
    reduction_gearbox: gearboxBinding,
    traction_inverter: invBinding,
    hv_busbar_harness: busbarBinding,
    vcu_controller: vcuBinding,
    hv_pdu_junction: pduBinding,
    dcdc_converter: dcdcBinding,
    aux_12v_battery: aux12vBinding,
    cooling_loop: coolingBinding,
    hvac_heat_pump: hvacBinding,
    radiator_fan_module: fanBinding,
    battery_thermal_plate: coldPlateBinding,
    brake_system: brakeBinding,
    abs_esp_module: espBinding,
    suspension_struts: strutBinding,
    tyres_hubs: wheelBinding,
    body_safety_cage: cageBinding,
    underbody_skid_plate: skidBinding,
    eps_steering_rack: epsBinding,
    adas_tcu_suite: adasBinding,
  }

  const pickableMeshes: THREE.Mesh[] = []
  for (const partId of Object.keys(parts) as DesignPartId[]) {
    for (const mesh of parts[partId].pickMeshes) {
      if (!mesh.userData.skipPick) {
        pickableMeshes.push(mesh)
      }
    }
  }
  return {
    moduleMeshes,
    moduleMaterials,
    moduleHighlightEdges,
    wheelSpinGroups,
    energyFlowMaterials,
    parts,
    pickableMeshes,
    specHooks: {
      bmsLedMat,
      ccs2LedMat,
      brakeRotorMat,
      brakeCaliperMat,
      coolingLiquidObjects,
      rearCoolingLoopObjects,
      coolingBodyMat,
      coolantFlowMaterials,
      radiatorFanRotors,
      strutSpringMat,
      strutDynamicGroups,
      tireMat,
      alloyMat,
      wheelAccentMat,
      inverterBodyMat,
      batteryRailMat,
      chargeStationGroup,
      chargeGunGroup,
      chargingFlowMaterials,
      stationStatusLedMat,
      ccs2InternalFlowMesh,
      drivetrainLayout: 'fwd',
      frontEduGroup,
      rearEduGroup,
      frontGearboxGroup,
      rearGearboxGroup,
      eduSpinBindings,
      chassisKinematics: {
        frontSubframe,
        rearSubframe,
        swayBarFront,
        swayBarRear,
        steeringRackGroup,
        steeringRackBody,
        corners,
        halfShafts,
      },
    },
  }
}
