import * as THREE from 'three'
import type { DesignPartId } from '../../types/telemetry'
import { buildBatteryAssembly } from '../parts/batteryAssembly'
import { buildPowerElectronicsAssembly } from '../parts/powerElectronics'
import {
  createCoolantFlowMaterial,
  createEnergyFlowMaterial,
} from '../thermalShader'
import {
  addWireframeOverlay,
  createPartBinding,
  registerPartGroup,
  tagMeshPart,
} from './geometryUtils'
import { makePartMat } from './materials'
import { buildWheelSpokesForStyle } from './wheels'
import {
  type PartVisualBinding,
  type SpecVisualHooks,
  WHEEL_RADIUS_M,
} from './types'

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

export function buildInternalVehicleAssemblies(root: THREE.Group): InternalAssembliesResult {
  // =========================================================================
  // MODULAR HIGH-DETAIL BATTERY PACK & POWER ELECTRONICS ASSEMBLIES
  // =========================================================================
  const batteryBuild = buildBatteryAssembly(root)
  const peBuild = buildPowerElectronicsAssembly(root)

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

  const {
    invBinding,
    obcBinding,
    dcdcBinding,
    pduBinding,
    busbarBinding,
    inverterBodyMat,
    energyFlowMaterials,
  } = peBuild

  // 7. PMSM Stator & Differential (Front eAxle core)
  const motorHousingMat = makePartMat(0x3a4454, 0.88, 0.28, 0x38bdf8, 1.45)
  const motorCopperMat = makePartMat(0xb85816, 0.93, 0.21, 0xf59e0b, 1.55)
  const motorGearboxMat = makePartMat(0x1e2530, 0.78, 0.36, 0x000000, 1.2)
  const motorAxleMat = makePartMat(0x7c8798, 0.92, 0.21, 0x000000, 1.5)

  const frontMotorGroup = new THREE.Group()
  frontMotorGroup.position.set(1.29, WHEEL_RADIUS_M, 0)
  const statorGeom = new THREE.CylinderGeometry(0.145, 0.145, 0.30, 24)
  statorGeom.rotateX(Math.PI / 2)
  frontMotorGroup.add(new THREE.Mesh(statorGeom, motorHousingMat))
  addWireframeOverlay(frontMotorGroup, statorGeom, 0x64748b, 0.55, 20)
  const windingGeom = new THREE.CylinderGeometry(0.132, 0.132, 0.35, 24)
  windingGeom.rotateX(Math.PI / 2)
  frontMotorGroup.add(new THREE.Mesh(windingGeom, motorCopperMat))
  const mFinGeom = new THREE.CylinderGeometry(0.162, 0.162, 0.014, 24)
  mFinGeom.rotateX(Math.PI / 2)
  for (let i = -3; i <= 3; i++) {
    const fin = new THREE.Mesh(mFinGeom, motorGearboxMat)
    fin.position.z = i * 0.04
    frontMotorGroup.add(fin)
  }
  const diffGeom = new THREE.BoxGeometry(0.24, 0.22, 0.22)
  const diffMesh = new THREE.Mesh(diffGeom, motorGearboxMat)
  diffMesh.position.set(-0.08, -0.02, 0.22)
  frontMotorGroup.add(diffMesh)
  addWireframeOverlay(diffMesh, diffGeom, 0x475569, 0.5, 20)
  const axleGeom = new THREE.CylinderGeometry(0.024, 0.024, 1.54, 12)
  axleGeom.rotateX(Math.PI / 2)
  frontMotorGroup.add(new THREE.Mesh(axleGeom, motorAxleMat))
  root.add(frontMotorGroup)

  const motorBinding = createPartBinding(
    'pmsm_motor',
    'PMSM Stator & Gearbox',
    'powertrain_drive',
    true,
    frontMotorGroup.position.clone(),
  )
  motorBinding.solidMaterials.push(motorHousingMat, motorCopperMat, motorGearboxMat, motorAxleMat)
  registerPartGroup(motorBinding, frontMotorGroup, new THREE.Vector3(0.20, -0.05, 0.0), 'front_axle')

  // 8. Thermal Cooling Loop (Radiator + pump + animated coolant tubing)
  const coolingGroup = new THREE.Group()
  root.add(coolingGroup)
  const coolingBodyMat = makePartMat(0x1f3644, 0.65, 0.38, 0x38bdf8)
  const radGeom = new THREE.BoxGeometry(0.055, 0.38, 0.74)
  const radMesh = new THREE.Mesh(radGeom, coolingBodyMat)
  radMesh.position.set(1.78, 0.48, 0)
  coolingGroup.add(radMesh)
  addWireframeOverlay(radMesh, radGeom, 0x38bdf8, 0.72, 20)

  const coolingLiquidObjects: THREE.Object3D[] = []
  const coolantFlowMaterials: THREE.ShaderMaterial[] = [...coldPlateFlowMaterials]

  const pumpGeom = new THREE.CylinderGeometry(0.065, 0.065, 0.16, 16)
  pumpGeom.rotateZ(Math.PI / 2)
  const pumpMesh = new THREE.Mesh(pumpGeom, coolingBodyMat)
  pumpMesh.position.set(1.52, 0.36, 0.24)
  coolingGroup.add(pumpMesh)
  coolingLiquidObjects.push(pumpMesh)

  const pipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.76, 0.44, 0.24),
    new THREE.Vector3(1.52, 0.36, 0.24),
    new THREE.Vector3(1.24, 0.32, 0.26),
    new THREE.Vector3(0.98, 0.23, 0.26),
  ])
  const pipeMesh = new THREE.Mesh(new THREE.TubeGeometry(pipeCurve, 28, 0.013, 10, false), coolingBodyMat)
  coolingGroup.add(pipeMesh)
  coolingLiquidObjects.push(pipeMesh)

  const coolantFlowMat = createCoolantFlowMaterial()
  const coolantFlowMesh = new THREE.Mesh(
    new THREE.TubeGeometry(pipeCurve, 32, 0.019, 10, false),
    coolantFlowMat,
  )
  tagMeshPart(coolantFlowMesh, 'cooling_loop', 'Thermal Cooling Loop & Chiller', 'thermal_cabin')
  coolingGroup.add(coolantFlowMesh)
  coolingLiquidObjects.push(coolantFlowMesh)
  coolantFlowMaterials.push(coolantFlowMat)

  const coolingBinding = createPartBinding(
    'cooling_loop',
    'Thermal Cooling Loop & Chiller',
    'thermal_cabin',
    true,
    new THREE.Vector3(1.72, 0.48, 0.08),
  )
  coolingBinding.solidMaterials.push(coolingBodyMat)
  registerPartGroup(coolingBinding, coolingGroup, new THREE.Vector3(0.36, 0.14, 0.0), 'front_overhang')

  // 9. Cabin HVAC Heat Pump (Firewall-mounted compressor assembly)
  const hvacGroup = new THREE.Group()
  hvacGroup.position.set(1.00, 0.68, -0.32)
  root.add(hvacGroup)
  const hvacMat = makePartMat(0x283546, 0.70, 0.38, 0x38bdf8)
  const hvacBoxGeom = new THREE.BoxGeometry(0.24, 0.16, 0.22)
  hvacGroup.add(new THREE.Mesh(hvacBoxGeom, hvacMat))
  addWireframeOverlay(hvacGroup, hvacBoxGeom, 0x64748b, 0.55, 20)
  const compGeom = new THREE.CylinderGeometry(0.055, 0.055, 0.16, 16)
  compGeom.rotateZ(Math.PI / 2)
  const compMesh = new THREE.Mesh(compGeom, hvacMat)
  compMesh.position.set(-0.02, -0.09, 0.04)
  hvacGroup.add(compMesh)
  const hvacBinding = createPartBinding(
    'hvac_heat_pump',
    'Cabin HVAC Heat Pump',
    'thermal_cabin',
    true,
    hvacGroup.position.clone(),
  )
  hvacBinding.solidMaterials.push(hvacMat)
  registerPartGroup(hvacBinding, hvacGroup, new THREE.Vector3(0.06, 0.32, -0.36), 'bulkhead')

  // 10. Regen + Hydraulic Brakes, 11. Suspension Struts + Control Arms, 12. Tyres & Hubs
  const brakeRotorMat = makePartMat(0x64748b, 0.91, 0.23, 0xef4444, 1.5)
  const brakeCaliperMat = makePartMat(0x334155, 0.60, 0.36, 0xf59e0b, 1.25)
  const strutDamperMat = makePartMat(0x232b38, 0.76, 0.38, 0x000000, 1.2)
  const strutSpringMat = makePartMat(0x38bdf8, 0.68, 0.32, 0x38bdf8, 1.3)
  const tireMat = makePartMat(0x15181f, 0.04, 0.87, 0xf59e0b, 0.42)
  const alloyMat = makePartMat(0x7c8798, 0.92, 0.20, 0x38bdf8, 1.55)

  const cornerSpecs: Array<{ x: number; z: number; signX: number; side: number }> = [
    { x: 1.29, z: 0.79, signX: 1, side: 1 },
    { x: 1.29, z: -0.79, signX: 1, side: -1 },
    { x: -1.29, z: 0.79, signX: -1, side: 1 },
    { x: -1.29, z: -0.79, signX: -1, side: -1 },
  ]

  const brakeBinding = createPartBinding(
    'brake_system',
    'Regen + Hydraulic Brakes',
    'chassis_brakes',
    true,
    new THREE.Vector3(1.29, WHEEL_RADIUS_M, 0.72),
  )
  brakeBinding.solidMaterials.push(brakeRotorMat, brakeCaliperMat)

  const strutBinding = createPartBinding(
    'suspension_struts',
    'MacPherson / Multi-Link Struts',
    'chassis_brakes',
    true,
    new THREE.Vector3(1.29, 0.56, 0.62),
  )
  strutBinding.solidMaterials.push(strutDamperMat, strutSpringMat)

  const wheelBinding = createPartBinding(
    'tyres_hubs',
    'Tyres & Wheel Hubs',
    'chassis_brakes',
    true,
    new THREE.Vector3(1.29, WHEEL_RADIUS_M, 0.79),
  )
  wheelBinding.solidMaterials.push(tireMat, alloyMat)

  const wheelSpinGroups: THREE.Group[] = []
  const strutDynamicGroups: Array<{ group: THREE.Group; baseY: number }> = []

  const tireProfile = [
    new THREE.Vector2(0.215, -0.105),
    new THREE.Vector2(0.305, -0.11),
    new THREE.Vector2(0.345, -0.088),
    new THREE.Vector2(0.345, 0.088),
    new THREE.Vector2(0.305, 0.11),
    new THREE.Vector2(0.215, 0.105),
    new THREE.Vector2(0.215, -0.105),
  ]
  const tireGeom = new THREE.LatheGeometry(tireProfile, 36)
  tireGeom.rotateX(Math.PI / 2)
  const rimGeom = new THREE.CylinderGeometry(0.215, 0.215, 0.18, 28, 1, true)
  rimGeom.rotateX(Math.PI / 2)
  const hubGeom = new THREE.CylinderGeometry(0.055, 0.06, 0.12, 18)
  hubGeom.rotateX(Math.PI / 2)

  const rotorGeom = new THREE.CylinderGeometry(0.165, 0.165, 0.024, 24)
  rotorGeom.rotateX(Math.PI / 2)
  const caliperGeom = new THREE.BoxGeometry(0.085, 0.11, 0.055)
  const damperRodGeom = new THREE.CylinderGeometry(0.018, 0.018, 0.40, 12)
  const coilRingGeom = new THREE.TorusGeometry(0.044, 0.009, 8, 20)
  coilRingGeom.rotateX(Math.PI / 2)
  const controlArmGeom = new THREE.BoxGeometry(0.14, 0.024, 0.34)
  const strutWireGeom = new THREE.CylinderGeometry(0.052, 0.052, 0.28, 12)

  for (const spec of cornerSpecs) {
    // 10. Brake disc & caliper
    const cornerBrake = new THREE.Group()
    cornerBrake.position.set(spec.x, WHEEL_RADIUS_M, spec.z - spec.side * 0.05)
    const rotorMesh = new THREE.Mesh(rotorGeom, brakeRotorMat)
    cornerBrake.add(rotorMesh)
    addWireframeOverlay(rotorMesh, rotorGeom, 0x64748b, 0.45, 22)
    const caliperMesh = new THREE.Mesh(caliperGeom, brakeCaliperMat)
    caliperMesh.position.set(0.11, 0.08, spec.side * 0.01)
    cornerBrake.add(caliperMesh)
    addWireframeOverlay(caliperMesh, caliperGeom, 0x94a3b8, 0.6, 20)
    root.add(cornerBrake)
    registerPartGroup(
      brakeBinding,
      cornerBrake,
      new THREE.Vector3(0, 0, spec.side * 0.18),
      'corner_wheel',
      spec.signX,
      spec.side,
    )

    // 11. Suspension strut + coil spring + control arm
    const cornerStrutWrap = new THREE.Group()
    cornerStrutWrap.position.set(spec.x, 0.56, spec.z - spec.side * 0.16)
    const oscGroup = new THREE.Group()
    oscGroup.rotation.z = spec.x > 0 ? 0.12 : -0.08
    oscGroup.add(new THREE.Mesh(damperRodGeom, strutDamperMat))
    for (let c = 0; c < 6; c++) {
      const coil = new THREE.Mesh(coilRingGeom, strutSpringMat)
      coil.position.y = -0.09 + c * 0.040
      coil.userData.skipPick = true
      oscGroup.add(coil)
    }
    const armMesh = new THREE.Mesh(controlArmGeom, strutDamperMat)
    armMesh.position.set(0, -0.20, -spec.side * 0.14)
    oscGroup.add(armMesh)
    addWireframeOverlay(
      oscGroup,
      strutWireGeom,
      0x475569,
      0.42,
      24,
    )
    cornerStrutWrap.add(oscGroup)
    root.add(cornerStrutWrap)
    strutDynamicGroups.push({ group: oscGroup, baseY: 0 })
    registerPartGroup(
      strutBinding,
      cornerStrutWrap,
      new THREE.Vector3(0, 0.14, spec.side * 0.10),
      'corner_strut',
      spec.signX,
      spec.side,
    )

    // 12. Tyre & Alloy Hub
    const cornerWheelMount = new THREE.Group()
    cornerWheelMount.position.set(spec.x, WHEEL_RADIUS_M, spec.z)
    const spinGroup = new THREE.Group()
    spinGroup.add(new THREE.Mesh(tireGeom, tireMat))
    spinGroup.add(new THREE.Mesh(rimGeom, alloyMat))
    const hubMesh = new THREE.Mesh(hubGeom, alloyMat)
    hubMesh.position.z = spec.side * 0.03
    spinGroup.add(hubMesh)
    spinGroup.add(buildWheelSpokesForStyle('aero_turbine_5', alloyMat, brakeCaliperMat, spec.side))
    addWireframeOverlay(spinGroup, tireGeom, 0x334155, 0.38, 28)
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
    )
  }
  strutWireGeom.dispose()

  // =========================================================================
  // NEW 12 INDIAN EV DESIGN STUDIO HARDWARE ASSEMBLIES (ZERO OVERLAP)
  // =========================================================================

  // 13. CCS2 DC / Type-2 AC Charge Inlet (Front nose/fender charging socket + LED ring)
  const ccs2Group = new THREE.Group()
  ccs2Group.position.set(1.94, 0.64, 0.34)
  root.add(ccs2Group)
  const ccs2HousingMat = makePartMat(0x1f2733, 0.72, 0.36, 0x000000, 1.2)
  const ccs2PinMat = makePartMat(0xd4761c, 0.94, 0.18, 0xf59e0b, 1.55)
  const ccs2LedMat = makePartMat(0x38bdf8, 0.25, 0.22, 0x38bdf8)
  ccs2LedMat.emissiveIntensity = 0.72

  const ccs2BodyGeom = new THREE.BoxGeometry(0.11, 0.15, 0.12)
  ccs2Group.add(new THREE.Mesh(ccs2BodyGeom, ccs2HousingMat))
  addWireframeOverlay(ccs2Group, ccs2BodyGeom, 0x38bdf8, 0.6, 20)

  const ccs2RingGeom = new THREE.TorusGeometry(0.048, 0.006, 10, 24)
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
  const ccs2CableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.04, -0.03, 0.0),
    new THREE.Vector3(-0.26, -0.10, 0.14),
    new THREE.Vector3(-0.62, -0.22, 0.14),
    new THREE.Vector3(-0.92, -0.14, -0.14),
  ])
  ccs2Group.add(new THREE.Mesh(new THREE.TubeGeometry(ccs2CableCurve, 20, 0.011, 8, false), ccs2PinMat))
  const ccs2InternalFlowMat = createEnergyFlowMaterial()
  ccs2InternalFlowMat.uniforms.uIsRegen.value = 1.0
  const ccs2InternalFlowMesh = new THREE.Mesh(
    new THREE.TubeGeometry(ccs2CableCurve, 28, 0.017, 10, false),
    ccs2InternalFlowMat,
  )
  ccs2InternalFlowMesh.userData.skipPick = true
  ccs2InternalFlowMesh.visible = false
  ccs2Group.add(ccs2InternalFlowMesh)

  // External EVSE charging pedestal + plugged CCS2 connector gun + animated energy pulse cable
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
  ccs2GunNozzle.position.set(2.04, 0.655, 0.34)
  chargeGunGroup.add(ccs2GunNozzle)

  const ccs2GunGrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.078, 0.056), stationBodyMat)
  ccs2GunGrip.position.set(2.14, 0.648, 0.34)
  chargeGunGroup.add(ccs2GunGrip)

  const ccs2GunBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.12, 10), stationPlinthMat)
  ccs2GunBoot.rotation.z = Math.PI / 2 - 0.18
  ccs2GunBoot.position.set(2.24, 0.625, 0.355)
  chargeGunGroup.add(ccs2GunBoot)

  const stationCordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(2.47, 0.92, 0.95),
    new THREE.Vector3(2.42, 0.42, 0.84),
    new THREE.Vector3(2.38, 0.12, 0.62),
    new THREE.Vector3(2.32, 0.38, 0.46),
    new THREE.Vector3(2.22, 0.615, 0.355),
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
  registerPartGroup(ccs2Binding, ccs2Group, new THREE.Vector3(0.32, 0.18, 0.18), 'front_overhang')

  // 14. Single-Speed Reduction Gearbox & Differential (Mated directly to PMSM -Z face)
  const gearboxGroup = new THREE.Group()
  gearboxGroup.position.set(1.25, WHEEL_RADIUS_M, -0.26)
  root.add(gearboxGroup)
  const gearboxMat = makePartMat(0x2a3442, 0.80, 0.34, 0x38bdf8)
  const gearboxRibMat = makePartMat(0x475569, 0.85, 0.28)

  const gbPrimaryGeom = new THREE.CylinderGeometry(0.135, 0.142, 0.15, 22)
  gbPrimaryGeom.rotateX(Math.PI / 2)
  gearboxGroup.add(new THREE.Mesh(gbPrimaryGeom, gearboxMat))
  addWireframeOverlay(gearboxGroup, gbPrimaryGeom, 0x94a3b8, 0.62, 20)

  const gbDiffBulbGeom = new THREE.CylinderGeometry(0.105, 0.105, 0.12, 20)
  gbDiffBulbGeom.rotateX(Math.PI / 2)
  const gbDiffBulb = new THREE.Mesh(gbDiffBulbGeom, gearboxMat)
  gbDiffBulb.position.set(-0.07, -0.025, -0.02)
  gearboxGroup.add(gbDiffBulb)
  addWireframeOverlay(gbDiffBulb, gbDiffBulbGeom, 0x64748b, 0.52, 20)

  const gbRibGeom = new THREE.BoxGeometry(0.24, 0.012, 0.14)
  for (let r = -2; r <= 2; r++) {
    const rib = new THREE.Mesh(gbRibGeom, gearboxRibMat)
    rib.position.set(0, r * 0.045, 0)
    rib.userData.skipPick = true
    gearboxGroup.add(rib)
  }
  const gearboxBinding = createPartBinding(
    'reduction_gearbox',
    'Single-Speed Reduction Gearbox',
    'powertrain_drive',
    false,
    gearboxGroup.position.clone(),
  )
  gearboxBinding.solidMaterials.push(gearboxMat, gearboxRibMat)
  registerPartGroup(gearboxBinding, gearboxGroup, new THREE.Vector3(-0.12, -0.08, -0.26), 'front_axle')

  // 15. Vehicle Control Unit (Shielded central aluminum ECU behind dashboard bulkhead)
  const vcuGroup = new THREE.Group()
  vcuGroup.position.set(0.76, 0.84, 0.08)
  root.add(vcuGroup)
  const vcuMat = makePartMat(0x3b4758, 0.82, 0.28, 0x38bdf8)
  const vcuPlugMat = makePartMat(0x161b22, 0.55, 0.45)

  const vcuBoxGeom = new THREE.BoxGeometry(0.18, 0.055, 0.22)
  vcuGroup.add(new THREE.Mesh(vcuBoxGeom, vcuMat))
  addWireframeOverlay(vcuGroup, vcuBoxGeom, 0x38bdf8, 0.65, 20)
  const vcuFinGeom = new THREE.BoxGeometry(0.16, 0.012, 0.014)
  for (let f = -3; f <= 3; f++) {
    const fin = new THREE.Mesh(vcuFinGeom, vcuMat)
    fin.position.set(0, 0.032, f * 0.026)
    fin.userData.skipPick = true
    vcuGroup.add(fin)
  }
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
  registerPartGroup(vcuBinding, vcuGroup, new THREE.Vector3(-0.08, 0.36, 0.06), 'bulkhead')

  // 16. HV Power Distribution Unit handled cleanly in buildPowerElectronicsAssembly

  // 17. 12V Auxiliary Battery (Front-left bay with +/- terminals)
  const aux12vGroup = new THREE.Group()
  aux12vGroup.position.set(1.46, 0.50, -0.38)
  root.add(aux12vGroup)
  const auxCaseMat = makePartMat(0x181e26, 0.45, 0.55)
  const auxPosMat = makePartMat(0xdc2626, 0.55, 0.35, 0xef4444)
  const auxNegMat = makePartMat(0x94a3b8, 0.85, 0.25)

  const auxBoxGeom = new THREE.BoxGeometry(0.22, 0.16, 0.16)
  aux12vGroup.add(new THREE.Mesh(auxBoxGeom, auxCaseMat))
  addWireframeOverlay(aux12vGroup, auxBoxGeom, 0x64748b, 0.55, 20)
  const auxTopGeom = new THREE.BoxGeometry(0.226, 0.02, 0.166)
  const auxTop = new THREE.Mesh(auxTopGeom, auxCaseMat)
  auxTop.position.y = 0.075
  aux12vGroup.add(auxTop)
  const postGeom = new THREE.CylinderGeometry(0.012, 0.012, 0.032, 12)
  const posPost = new THREE.Mesh(postGeom, auxPosMat)
  posPost.position.set(0.06, 0.098, 0.045)
  aux12vGroup.add(posPost)
  const negPost = new THREE.Mesh(postGeom, auxNegMat)
  negPost.position.set(-0.06, 0.098, -0.045)
  aux12vGroup.add(negPost)
  const aux12vBinding = createPartBinding(
    'aux_12v_battery',
    '12V Auxiliary Battery',
    'power_electronics',
    false,
    aux12vGroup.position.clone(),
  )
  aux12vBinding.solidMaterials.push(auxCaseMat, auxPosMat, auxNegMat)
  registerPartGroup(aux12vBinding, aux12vGroup, new THREE.Vector3(0.14, 0.30, -0.26), 'front_overhang')

  // 18. Front Condenser & Dual-Shroud Cooling Fan Module (Directly behind radiator core)
  const fanGroup = new THREE.Group()
  fanGroup.position.set(1.70, 0.48, 0.0)
  root.add(fanGroup)
  const fanShroudMat = makePartMat(0x1b222c, 0.62, 0.42)
  const fanBladeMat = makePartMat(0x38bdf8, 0.55, 0.34, 0x38bdf8)
  const radiatorFanRotors: THREE.Group[] = []

  const shroudFrameGeom = new THREE.BoxGeometry(0.025, 0.36, 0.72)
  fanGroup.add(new THREE.Mesh(shroudFrameGeom, fanShroudMat))
  addWireframeOverlay(fanGroup, shroudFrameGeom, 0x475569, 0.5, 20)

  const shroudRingGeom = new THREE.TorusGeometry(0.145, 0.012, 10, 26)
  shroudRingGeom.rotateY(Math.PI / 2)
  const fanHubGeom = new THREE.CylinderGeometry(0.034, 0.034, 0.028, 16)
  fanHubGeom.rotateZ(Math.PI / 2)
  const bladeGeom = new THREE.BoxGeometry(0.008, 0.115, 0.026)

  for (const zCenter of [-0.18, 0.18]) {
    const ring = new THREE.Mesh(shroudRingGeom, fanShroudMat)
    ring.position.set(-0.012, 0, zCenter)
    fanGroup.add(ring)

    const rotor = new THREE.Group()
    rotor.position.set(-0.016, 0, zCenter)
    rotor.add(new THREE.Mesh(fanHubGeom, fanShroudMat))
    for (let b = 0; b < 6; b++) {
      const ang = (b * Math.PI * 2) / 6
      const blade = new THREE.Mesh(bladeGeom, fanBladeMat)
      blade.position.set(0, Math.cos(ang) * 0.075, Math.sin(ang) * 0.075)
      blade.rotation.x = ang
      blade.rotation.y = 0.35
      blade.userData.skipPick = true
      rotor.add(blade)
    }
    fanGroup.add(rotor)
    radiatorFanRotors.push(rotor)
  }
  const fanBinding = createPartBinding(
    'radiator_fan_module',
    'Front Condenser & Cooling Fan',
    'thermal_cabin',
    false,
    fanGroup.position.clone(),
  )
  fanBinding.solidMaterials.push(fanShroudMat, fanBladeMat)
  registerPartGroup(fanBinding, fanGroup, new THREE.Vector3(0.24, 0.14, 0.0), 'front_overhang')

  // 19. Under-Cell Cold Plate & TIM Interface handled cleanly in buildBatteryAssembly

  // 20. ABS / EBD / ESC Hydraulic Modulator Block (Near right firewall)
  const espGroup = new THREE.Group()
  espGroup.position.set(1.00, 0.69, 0.20)
  root.add(espGroup)
  const espBlockMat = makePartMat(0x64748b, 0.86, 0.26, 0x38bdf8)
  const espMotorMat = makePartMat(0x1f2733, 0.65, 0.42)

  const espBlockGeom = new THREE.BoxGeometry(0.13, 0.11, 0.13)
  espGroup.add(new THREE.Mesh(espBlockGeom, espBlockMat))
  addWireframeOverlay(espGroup, espBlockGeom, 0x94a3b8, 0.6, 20)
  const espDrumGeom = new THREE.CylinderGeometry(0.042, 0.042, 0.08, 16)
  espDrumGeom.rotateZ(Math.PI / 2)
  const espDrum = new THREE.Mesh(espDrumGeom, espMotorMat)
  espDrum.position.set(-0.095, -0.01, 0)
  espGroup.add(espDrum)
  const lineStubGeom = new THREE.CylinderGeometry(0.005, 0.005, 0.04, 8)
  for (const [lx, lz] of [
    [-0.03, -0.035],
    [-0.03, 0.035],
    [0.03, -0.035],
    [0.03, 0.035],
  ] as const) {
    const stub = new THREE.Mesh(lineStubGeom, espBlockMat)
    stub.position.set(lx, 0.07, lz)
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
  registerPartGroup(espBinding, espGroup, new THREE.Vector3(0.0, 0.30, 0.28), 'bulkhead')

  // 21. Body Safety Cage (Internal high-tensile A/B/C-pillars + sills + roof rails)
  const cageGroup = new THREE.Group()
  root.add(cageGroup)
  const cageMat = makePartMat(0x334155, 0.82, 0.32, 0x38bdf8)
  const addStrutBeam = (p1: THREE.Vector3, p2: THREE.Vector3, radius = 0.022): void => {
    const dir = new THREE.Vector3().subVectors(p2, p1)
    const len = dir.length()
    const geom = new THREE.CylinderGeometry(radius, radius, len, 10)
    const mesh = new THREE.Mesh(geom, cageMat)
    mesh.position.copy(p1).addScaledVector(dir, 0.5)
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
    cageGroup.add(mesh)
    addWireframeOverlay(mesh, geom, 0x64748b, 0.45, 22)
  }

  for (const side of [-1, 1]) {
    const sillZ = side * 0.72
    const roofZ = side * 0.60
    const waistZ = side * 0.68
    // Rocker sill & upper cant rail
    addStrutBeam(new THREE.Vector3(-1.08, 0.27, sillZ), new THREE.Vector3(1.08, 0.27, sillZ), 0.028)
    addStrutBeam(new THREE.Vector3(0.28, 1.50, roofZ), new THREE.Vector3(-1.18, 1.49, roofZ), 0.022)
    // A, B, C pillars
    addStrutBeam(new THREE.Vector3(1.00, 0.94, waistZ), new THREE.Vector3(0.28, 1.50, roofZ), 0.022)
    addStrutBeam(new THREE.Vector3(-0.32, 0.28, sillZ), new THREE.Vector3(-0.32, 1.50, roofZ), 0.024)
    addStrutBeam(new THREE.Vector3(-1.18, 1.49, roofZ), new THREE.Vector3(-1.68, 0.98, waistZ), 0.022)
    // Front shotgun & rear crash rails
    addStrutBeam(new THREE.Vector3(1.06, 0.56, side * 0.56), new THREE.Vector3(1.94, 0.56, side * 0.50), 0.022)
    addStrutBeam(new THREE.Vector3(-1.06, 0.54, side * 0.56), new THREE.Vector3(-1.90, 0.56, side * 0.52), 0.022)
  }
  // Roof crossbows + front/rear crash crossmembers
  addStrutBeam(new THREE.Vector3(0.28, 1.50, -0.60), new THREE.Vector3(0.28, 1.50, 0.60), 0.02)
  addStrutBeam(new THREE.Vector3(-0.32, 1.50, -0.60), new THREE.Vector3(-0.32, 1.50, 0.60), 0.02)
  addStrutBeam(new THREE.Vector3(-1.18, 1.49, -0.60), new THREE.Vector3(-1.18, 1.49, 0.60), 0.02)
  addStrutBeam(new THREE.Vector3(1.94, 0.56, -0.52), new THREE.Vector3(1.94, 0.56, 0.52), 0.026)
  addStrutBeam(new THREE.Vector3(-1.90, 0.56, -0.54), new THREE.Vector3(-1.90, 0.56, 0.54), 0.026)

  const cageBinding = createPartBinding(
    'body_safety_cage',
    'High-Tensile Safety Cage',
    'body_safety',
    false,
    new THREE.Vector3(-0.32, 1.25, 0.62),
  )
  cageBinding.solidMaterials.push(cageMat)
  registerPartGroup(cageBinding, cageGroup, new THREE.Vector3(0, 0.24, 0), 'cage')

  // 22. Underbody IP67 Battery Armor Skid Plate (Seated cleanly under cold plate)
  const skidGroup = new THREE.Group()
  skidGroup.position.set(0, 0.145, 0)
  root.add(skidGroup)
  const skidMat = makePartMat(0x1f2732, 0.68, 0.45, 0x38bdf8)
  const skidRibMat = makePartMat(0x334155, 0.75, 0.38)

  const skidPlateGeom = new THREE.BoxGeometry(2.12, 0.014, 1.28)
  skidGroup.add(new THREE.Mesh(skidPlateGeom, skidMat))
  addWireframeOverlay(skidGroup, skidPlateGeom, 0x475569, 0.62, 20)
  const skidRibGeom = new THREE.BoxGeometry(2.04, 0.008, 0.036)
  for (const zOff of [-0.48, -0.24, 0.0, 0.24, 0.48]) {
    const rib = new THREE.Mesh(skidRibGeom, skidRibMat)
    rib.position.set(0, -0.01, zOff)
    skidGroup.add(rib)
  }
  const frontLipGeom = new THREE.BoxGeometry(0.14, 0.014, 1.22)
  const frontLip = new THREE.Mesh(frontLipGeom, skidMat)
  frontLip.position.set(1.11, 0.022, 0)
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
  registerPartGroup(skidBinding, skidGroup, new THREE.Vector3(0, -0.46, 0), 'floor_pack')

  // 23. Electric Power Steering Rack (Rack tube, tie rods, assist motor & RHD steering column)
  const epsGroup = new THREE.Group()
  epsGroup.position.set(1.10, 0.455, 0.0)
  root.add(epsGroup)
  const epsRackMat = makePartMat(0x475569, 0.85, 0.28, 0x38bdf8)
  const epsMotorMat = makePartMat(0x232c3a, 0.74, 0.34)

  const rackGeom = new THREE.CylinderGeometry(0.022, 0.022, 0.92, 14)
  rackGeom.rotateX(Math.PI / 2)
  epsGroup.add(new THREE.Mesh(rackGeom, epsRackMat))
  addWireframeOverlay(epsGroup, rackGeom, 0x94a3b8, 0.5, 20)

  const assistGeom = new THREE.CylinderGeometry(0.038, 0.038, 0.14, 16)
  assistGeom.rotateX(Math.PI / 2)
  const assistMesh = new THREE.Mesh(assistGeom, epsMotorMat)
  assistMesh.position.set(0.02, 0.0, -0.22)
  epsGroup.add(assistMesh)

  for (const side of [-1, 1]) {
    const tieGeom = new THREE.CylinderGeometry(0.011, 0.011, 0.28, 10)
    tieGeom.rotateX(Math.PI / 2)
    const tie = new THREE.Mesh(tieGeom, epsRackMat)
    tie.position.set(0.09, -0.055, side * 0.54)
    tie.rotation.y = side * -0.58
    tie.rotation.x = side * 0.36
    epsGroup.add(tie)
  }

  const colStart = new THREE.Vector3(0.0, 0.01, 0.38)
  const colEnd = new THREE.Vector3(-0.50, 0.46, 0.38)
  const colDir = new THREE.Vector3().subVectors(colEnd, colStart)
  const colGeom = new THREE.CylinderGeometry(0.018, 0.018, colDir.length(), 12)
  const colMesh = new THREE.Mesh(colGeom, epsRackMat)
  colMesh.position.copy(colStart).addScaledVector(colDir, 0.5)
  colMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), colDir.clone().normalize())
  epsGroup.add(colMesh)

  const wheelRimGeom = new THREE.TorusGeometry(0.145, 0.016, 10, 24)
  const steeringWheel = new THREE.Mesh(wheelRimGeom, epsMotorMat)
  steeringWheel.position.copy(colEnd)
  steeringWheel.rotation.y = Math.PI / 2
  steeringWheel.rotation.x = -0.35
  epsGroup.add(steeringWheel)

  const epsBinding = createPartBinding(
    'eps_steering_rack',
    'EPS Steering Rack & Column',
    'body_safety',
    false,
    epsGroup.position.clone(),
  )
  epsBinding.solidMaterials.push(epsRackMat, epsMotorMat)
  registerPartGroup(epsBinding, epsGroup, new THREE.Vector3(0.14, 0.16, 0.0), 'front_axle')

  // 24. Level 2 ADAS + Connected TCU Suite (Front radar + windshield camera + shark-fin TCU)
  const adasMat = makePartMat(0x1b2430, 0.70, 0.32, 0x38bdf8)
  const adasLensMat = makePartMat(0x38bdf8, 0.45, 0.20, 0x38bdf8)

  const adasRadarGroup = new THREE.Group()
  adasRadarGroup.position.set(2.04, 0.42, 0.0)
  const radarGeom = new THREE.BoxGeometry(0.055, 0.095, 0.18)
  const radarMesh = new THREE.Mesh(radarGeom, adasMat)
  adasRadarGroup.add(radarMesh)
  addWireframeOverlay(radarMesh, radarGeom, 0x38bdf8, 0.65, 20)
  root.add(adasRadarGroup)

  const adasCamGroup = new THREE.Group()
  adasCamGroup.position.set(0.42, 1.40, 0.0)
  const camHousingGeom = new THREE.BoxGeometry(0.11, 0.055, 0.14)
  adasCamGroup.add(new THREE.Mesh(camHousingGeom, adasMat))
  const lensGeom = new THREE.CylinderGeometry(0.014, 0.014, 0.02, 12)
  lensGeom.rotateZ(Math.PI / 2)
  const lensMesh = new THREE.Mesh(lensGeom, adasLensMat)
  lensMesh.position.set(0.06, 0.0, 0.0)
  adasCamGroup.add(lensMesh)
  root.add(adasCamGroup)

  const adasFinGroup = new THREE.Group()
  adasFinGroup.position.set(-1.04, 1.58, 0.0)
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
    new THREE.Vector3(0.42, 1.40, 0.0),
  )
  adasBinding.solidMaterials.push(adasMat, adasLensMat)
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
      coolingBodyMat,
      coolantFlowMaterials,
      radiatorFanRotors,
      strutSpringMat,
      strutDynamicGroups,
      tireMat,
      alloyMat,
      inverterBodyMat,
      batteryRailMat,
      chargeStationGroup,
      chargeGunGroup,
      chargingFlowMaterials,
      stationStatusLedMat,
      ccs2InternalFlowMesh,
    },
  }
}