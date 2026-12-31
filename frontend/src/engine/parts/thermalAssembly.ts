import * as THREE from 'three'
import { createCoolantFlowMaterial } from '../thermalShader'
import {
  addWireframeOverlay,
  appendSubLocalExplode,
  createPartBinding,
  registerPartGroup,
  tagSubAssembly,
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

function buildHeatExchangerFins(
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
    dummy.updateMatrix()
    inst.setMatrixAt(i, dummy.matrix)
  }
  inst.instanceMatrix.needsUpdate = true
  inst.computeBoundingSphere()
  inst.userData.skipPick = true
  return inst
}

function addHoseClampCollars(
  parent: THREE.Object3D,
  curve: THREE.CatmullRomCurve3,
  radius: number,
  clampMat: THREE.Material,
): void {
  for (const u of [0.03, 0.97]) {
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.28, radius * 1.28, 0.018, 12),
      clampMat,
    )
    collar.position.copy(curve.getPoint(u))
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangent(u).normalize())
    collar.userData.skipPick = true
    parent.add(collar)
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
  // 1. DUAL-LOOP LIQUID COOLING LOOP (LT Radiator, Pump, Chiller, Reservoir, Hot/Cold Hoses)
  // =========================================================================
  const coolingGroup = new THREE.Group()
  root.add(coolingGroup)

  const coolingBodyMat = makePartMat(0x1f3644, 0.68, 0.36, 0x38bdf8, 1.3)
  const radAluMat = makePartMat(0x7c8a9b, 0.9, 0.24, 0x000000, 1.5)
  const chillerPlateMat = makePartMat(0x94a3b8, 0.92, 0.22, 0x38bdf8, 1.55)
  const coldHoseMat = makePartMat(0x0284c7, 0.38, 0.45, 0x38bdf8, 1.1)
  const hotHoseMat = makePartMat(0xd97706, 0.38, 0.45, 0xf59e0b, 1.1)
  const clampRubberMat = makePartMat(0x11151b, 0.15, 0.78)
  const reservoirShellMat = makeGlazingPartMat(0xdbeafe, 0.34, 0x38bdf8)
  const glycolFluidMat = makePartMat(0x0ea5e9, 0.25, 0.3, 0x38bdf8, 1.2)

  // 1A. Front Low-Temp (LT) Glycol Radiator Core with End Tanks & Louvered Fins
  const ltRadiatorSub = new THREE.Group()
  ltRadiatorSub.position.set(1.775, 0.48, 0)
  const ltCoreGeom = new THREE.BoxGeometry(0.036, 0.36, 0.68)
  ltRadiatorSub.add(new THREE.Mesh(ltCoreGeom, coolingBodyMat))
  addWireframeOverlay(ltRadiatorSub, ltCoreGeom, 0x38bdf8, 0.65, 20)

  const ltFins = buildHeatExchangerFins(0.04, 0.34, 0.64, 18, radAluMat)
  ltRadiatorSub.add(ltFins)

  const sideTankGeom = new THREE.BoxGeometry(0.052, 0.38, 0.044)
  for (const tz of [-0.36, 0.36]) {
    const tank = new THREE.Mesh(sideTankGeom, coolingBodyMat)
    tank.position.z = tz
    ltRadiatorSub.add(tank)
  }
  coolingGroup.add(ltRadiatorSub)

  // 1B. Electric Centrifugal Coolant Pump (Volute Housing + Motor Barrel + Impeller Flange)
  const pumpSub = new THREE.Group()
  pumpSub.position.set(1.52, 0.355, 0.24)
  const pumpMotorGeom = new THREE.CylinderGeometry(0.046, 0.046, 0.125, 16)
  pumpMotorGeom.rotateZ(Math.PI / 2)
  pumpSub.add(new THREE.Mesh(pumpMotorGeom, coolingBodyMat))
  const pumpVoluteGeom = new THREE.CylinderGeometry(0.062, 0.056, 0.044, 16)
  pumpVoluteGeom.rotateZ(Math.PI / 2)
  const volute = new THREE.Mesh(pumpVoluteGeom, radAluMat)
  volute.position.x = 0.068
  pumpSub.add(volute)
  addWireframeOverlay(volute, pumpVoluteGeom, 0x38bdf8, 0.55, 20)
  coolingGroup.add(pumpSub)
  coolingLiquidObjects.push(pumpSub)

  // 1C. Brazed-Plate Battery Chiller Heat Exchanger Block (Alternating 316L Plates + Manifolds)
  const chillerSub = new THREE.Group()
  chillerSub.position.set(1.12, 0.385, 0.27)
  const chillerBlockGeom = new THREE.BoxGeometry(0.145, 0.095, 0.095)
  chillerSub.add(new THREE.Mesh(chillerBlockGeom, chillerPlateMat))
  addWireframeOverlay(chillerSub, chillerBlockGeom, 0x38bdf8, 0.65, 20)
  const stackedPlateGeom = new THREE.BoxGeometry(0.008, 0.102, 0.102)
  for (let p = -4; p <= 4; p++) {
    const plate = new THREE.Mesh(stackedPlateGeom, p % 2 === 0 ? radAluMat : coolingBodyMat)
    plate.position.x = p * 0.015
    plate.userData.skipPick = true
    chillerSub.add(plate)
  }
  coolingGroup.add(chillerSub)
  coolingLiquidObjects.push(chillerSub)

  // 1D. Translucent Pressurized Glycol Expansion & Degas Reservoir + Spring Relief Cap
  const reservoirSub = new THREE.Group()
  reservoirSub.position.set(1.54, 0.66, -0.26)
  const tankOuterGeom = new THREE.CylinderGeometry(0.062, 0.056, 0.11, 18)
  reservoirSub.add(new THREE.Mesh(tankOuterGeom, reservoirShellMat))
  addWireframeOverlay(reservoirSub, tankOuterGeom, 0x93c5fd, 0.45, 22)
  const tankFluidGeom = new THREE.CylinderGeometry(0.052, 0.048, 0.062, 16)
  const tankFluid = new THREE.Mesh(tankFluidGeom, glycolFluidMat)
  tankFluid.position.y = -0.018
  reservoirSub.add(tankFluid)
  const capGeom = new THREE.CylinderGeometry(0.026, 0.028, 0.022, 14)
  const cap = new THREE.Mesh(capGeom, clampRubberMat)
  cap.position.y = 0.062
  reservoirSub.add(cap)
  coolingGroup.add(reservoirSub)
  coolingLiquidObjects.push(reservoirSub)

  // 1E. Dual-Loop Hot & Cold Coolant Hoses Routed Cleanly Between Radiator, EDU, Inverter & Cold Plate
  const coldHosesSub = new THREE.Group()
  const coldRoutes: THREE.Vector3[][] = [
    // Radiator bottom outlet -> Electric Pump -> Chiller
    [
      new THREE.Vector3(1.76, 0.35, 0.28),
      new THREE.Vector3(1.66, 0.35, 0.26),
      new THREE.Vector3(1.54, 0.355, 0.24),
      new THREE.Vector3(1.32, 0.365, 0.27),
      new THREE.Vector3(1.16, 0.38, 0.27),
    ],
    // Chiller cold supply -> Serpentine Battery Cold Plate LH inlet (+Z)
    [
      new THREE.Vector3(1.09, 0.35, 0.31),
      new THREE.Vector3(1.06, 0.24, 0.42),
      new THREE.Vector3(1.01, 0.168, 0.46),
    ],
    // Multi-Way Heat Pump Manifold Valve -> LT Radiator cool crossover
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
    addHoseClampCollars(coldHosesSub, curve, 0.012, clampRubberMat)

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
    // Front EDU Jacket -> SiC Inverter Coolant Barb -> LT Radiator hot upper inlet
    [
      new THREE.Vector3(1.32, 0.39, 0.14),
      new THREE.Vector3(1.4, 0.47, 0.15),
      new THREE.Vector3(1.445, 0.564, 0.14),
      new THREE.Vector3(1.58, 0.59, 0.22),
      new THREE.Vector3(1.76, 0.58, 0.31),
    ],
    // Battery Cold Plate warm return (-Z) -> Heat Pump Multi-Way Valve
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
    addHoseClampCollars(hotHosesSub, curve, 0.012, clampRubberMat)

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
  addHoseClampCollars(rearBranchSub, rearBranchCurve, 0.01, clampRubberMat)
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
    reservoirShellMat,
    glycolFluidMat,
  )

  tagSubAssembly(ltRadiatorSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'LT Glycol Radiator Core & Louver Fins',
    explodeVector: new THREE.Vector3(0.32, 0.08, 0.0),
  })
  tagSubAssembly(pumpSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: '12V Electric Centrifugal Coolant Pump',
    explodeVector: new THREE.Vector3(0.16, 0.12, 0.24),
  })
  tagSubAssembly(chillerSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'Brazed-Plate Battery Chiller Heat Exchanger',
    explodeVector: new THREE.Vector3(0.06, 0.18, 0.26),
  })
  tagSubAssembly(reservoirSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'Pressurized Glycol Expansion Reservoir',
    explodeVector: new THREE.Vector3(0.12, 0.26, -0.22),
  })
  tagSubAssembly(coldHosesSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'Cold Supply Glycol Circuit Hoses',
    explodeVector: new THREE.Vector3(0.06, 0.08, 0.1),
  })
  tagSubAssembly(hotHosesSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'Hot Return EDU/Inverter Coolant Hoses',
    explodeVector: new THREE.Vector3(0.06, 0.12, -0.1),
  })
  tagSubAssembly(rearBranchSub, {
    partId: 'cooling_loop',
    partName: 'Thermal Cooling Loop & Chiller',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'Rear E-Axle Thermal Branch Loop',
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
  // 2. CABIN HVAC HEAT PUMP + SCROLL COMPRESSOR + MULTI-WAY MANIFOLD VALVE
  // =========================================================================
  const hvacGroup = new THREE.Group()
  hvacGroup.position.set(1.0, 0.68, -0.32)
  root.add(hvacGroup)

  const hvacMat = makePartMat(0x283546, 0.72, 0.36, 0x38bdf8, 1.3)
  const hvacAluMat = makePartMat(0x748499, 0.9, 0.24, 0x000000, 1.45)
  const hvacBrassMat = makePartMat(0xd48c28, 0.88, 0.26, 0xf59e0b, 1.4)

  const hvacBoxGeom = new THREE.BoxGeometry(0.24, 0.15, 0.22)
  hvacGroup.add(new THREE.Mesh(hvacBoxGeom, hvacMat))
  addWireframeOverlay(hvacGroup, hvacBoxGeom, 0x64748b, 0.55, 20)

  // HV Scroll Compressor cylinder under HVAC plenum
  const compSubGroup = new THREE.Group()
  compSubGroup.position.set(-0.02, -0.1, 0.04)
  const compGeom = new THREE.CylinderGeometry(0.056, 0.056, 0.165, 18)
  compGeom.rotateZ(Math.PI / 2)
  compSubGroup.add(new THREE.Mesh(compGeom, hvacAluMat))
  addWireframeOverlay(compSubGroup, compGeom, 0x94a3b8, 0.45, 22)
  hvacGroup.add(compSubGroup)

  // Multi-Way Heat Pump Proportional Manifold Valve (5-port block + stepper actuator turret)
  const valveSubGroup = new THREE.Group()
  valveSubGroup.position.set(0.2, -0.2, 0.1)
  const valveBlockGeom = new THREE.BoxGeometry(0.075, 0.054, 0.075)
  valveSubGroup.add(new THREE.Mesh(valveBlockGeom, hvacBrassMat))
  addWireframeOverlay(valveSubGroup, valveBlockGeom, 0xf59e0b, 0.5, 20)
  const actuatorTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.042, 16), hvacMat)
  actuatorTurret.position.y = 0.044
  valveSubGroup.add(actuatorTurret)
  const portNippleGeom = new THREE.CylinderGeometry(0.011, 0.011, 0.028, 10)
  portNippleGeom.rotateZ(Math.PI / 2)
  for (const pz of [-0.022, 0.022]) {
    const port = new THREE.Mesh(portNippleGeom, hvacAluMat)
    port.position.set(0.046, 0, pz)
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

  tagSubAssembly(compSubGroup, {
    partId: 'hvac_heat_pump',
    partName: 'Cabin HVAC Heat Pump',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'HV Electric Scroll Compressor',
    explodeVector: new THREE.Vector3(0.0, -0.1, 0.12),
  })
  tagSubAssembly(valveSubGroup, {
    partId: 'hvac_heat_pump',
    partName: 'Cabin HVAC Heat Pump',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'Multi-Way Heat Pump Manifold Valve',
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
    'Cabin HVAC Box & Ceramic PTC Core',
  )
  appendSubLocalExplode(hvacBinding, compSubGroup, new THREE.Vector3(0.0, -0.1, 0.12))
  appendSubLocalExplode(hvacBinding, valveSubGroup, new THREE.Vector3(0.14, 0.1, 0.16))

  // =========================================================================
  // 3. FRONT AC CONDENSER FINS + DUAL SHROUD COOLING FAN ASSEMBLY
  // =========================================================================
  const fanGroup = new THREE.Group()
  fanGroup.position.set(1.7, 0.48, 0.0)
  root.add(fanGroup)

  const fanShroudMat = makePartMat(0x1b222c, 0.64, 0.42)
  const fanBladeMat = makePartMat(0x38bdf8, 0.55, 0.34, 0x38bdf8)
  const condenserMat = makePartMat(0x64748b, 0.88, 0.25, 0x000000, 1.45)

  // Front AC Subcooler Condenser Core + High-Density Louver Fins directly ahead of LT radiator
  const condenserSubGroup = new THREE.Group()
  condenserSubGroup.position.set(0.135, 0, 0)
  const condGeom = new THREE.BoxGeometry(0.026, 0.35, 0.68)
  condenserSubGroup.add(new THREE.Mesh(condGeom, condenserMat))
  addWireframeOverlay(condenserSubGroup, condGeom, 0x94a3b8, 0.58, 20)
  const condFins = buildHeatExchangerFins(0.03, 0.33, 0.64, 22, condenserMat)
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
  const fanHubGeom = new THREE.CylinderGeometry(0.034, 0.034, 0.028, 16)
  fanHubGeom.rotateZ(Math.PI / 2)
  const bladeGeom = new THREE.BoxGeometry(0.008, 0.115, 0.026)

  const radiatorFanRotors: THREE.Group[] = []
  for (const zCenter of [-0.18, 0.18]) {
    const ring = new THREE.Mesh(shroudRingGeom, fanShroudMat)
    ring.position.set(-0.012, 0, zCenter)
    shroudSubGroup.add(ring)

    const rotor = new THREE.Group()
    rotor.position.set(-0.016, 0, zCenter)
    rotor.userData.spinAxis = 'x'
    rotor.userData.spinRatio = 1.0
    rotor.userData.spinSource = 'fan'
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

  tagSubAssembly(condenserSubGroup, {
    partId: 'radiator_fan_module',
    partName: 'Front Condenser & Cooling Fan',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'Front AC Condenser Core & Fin Array',
    explodeVector: new THREE.Vector3(0.22, 0.04, 0),
  })
  tagSubAssembly(shroudSubGroup, {
    partId: 'radiator_fan_module',
    partName: 'Front Condenser & Cooling Fan',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'Dual-Shroud Brushless Cooling Fans',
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
    'Dual-Shroud Cooling Fan Assembly',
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
