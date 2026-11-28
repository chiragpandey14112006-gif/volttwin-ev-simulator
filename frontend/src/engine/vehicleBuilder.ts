import * as THREE from 'three'
import type { PartId } from '../types/telemetry'
import {
  createCoolantFlowMaterial,
  createEnergyFlowMaterial,
  createThermalModuleMaterial,
} from './thermalShader'

export const WHEEL_RADIUS_M = 0.345
export const NUM_BATTERY_MODULES = 16

export interface PartMovableEntry {
  obj: THREE.Object3D
  assembledPosition: THREE.Vector3
  explodedPosition: THREE.Vector3
}

export interface PartVisualBinding {
  id: PartId
  name: string
  anchorLocal: THREE.Vector3
  pickMeshes: THREE.Mesh[]
  edges: THREE.LineSegments[]
  solidMaterials: THREE.MeshStandardMaterial[]
  movableEntries: PartMovableEntry[]
}

export interface SpecVisualHooks {
  bmsLedMat: THREE.MeshStandardMaterial
  brakeRotorMat: THREE.MeshStandardMaterial
  brakeCaliperMat: THREE.MeshStandardMaterial
  coolingLiquidObjects: THREE.Object3D[]
  coolingBodyMat: THREE.MeshStandardMaterial
  coolantFlowMaterials: THREE.ShaderMaterial[]
  strutSpringMat: THREE.MeshStandardMaterial
  strutDynamicGroups: Array<{ group: THREE.Group; baseY: number }>
  tireMat: THREE.MeshStandardMaterial
  alloyMat: THREE.MeshStandardMaterial
  inverterBodyMat: THREE.MeshStandardMaterial
  batteryRailMat: THREE.MeshStandardMaterial
}

export interface VehicleRig {
  root: THREE.Group
  moduleMeshes: THREE.Mesh[]
  moduleMaterials: THREE.ShaderMaterial[]
  moduleHighlightEdges: THREE.LineSegments[]
  wheelSpinGroups: THREE.Group[]
  shellMaterials: THREE.MeshPhysicalMaterial[]
  shellEdges: THREE.LineSegments[]
  shellMovableEntries: PartMovableEntry[]
  energyFlowMaterials: THREE.ShaderMaterial[]
  parts: Record<PartId, PartVisualBinding>
  pickableMeshes: THREE.Mesh[]
  specHooks: SpecVisualHooks
}

function addWireframeOverlay(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  color: number,
  opacity: number,
  thresholdAngle = 16,
): THREE.LineSegments {
  const edges = new THREE.EdgesGeometry(geometry, thresholdAngle)
  const lineMat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  })
  const lines = new THREE.LineSegments(edges, lineMat)
  parent.add(lines)
  return lines
}

function tagMeshPart(
  mesh: THREE.Mesh,
  partId: PartId,
  partName: string,
  moduleId?: number,
): void {
  mesh.userData =
    moduleId !== undefined
      ? { partId, partName, moduleId }
      : { partId, partName }
}

function createLowerBodyGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  const frontAxleX = 1.29
  const rearAxleX = -1.29
  const archR = 0.41

  shape.moveTo(-2.0, 0.25)
  shape.lineTo(rearAxleX - archR, 0.25)
  shape.absarc(rearAxleX, 0.345, archR, Math.PI + 0.234, -0.234, true)
  shape.lineTo(frontAxleX - archR, 0.25)
  shape.absarc(frontAxleX, 0.345, archR, Math.PI + 0.234, -0.234, true)
  shape.lineTo(2.02, 0.25)
  shape.lineTo(2.08, 0.56)
  shape.lineTo(1.98, 0.84)
  shape.lineTo(1.06, 0.99)
  shape.lineTo(-1.82, 1.02)
  shape.lineTo(-2.04, 0.62)
  shape.lineTo(-2.0, 0.25)

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: 1.66,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 20,
  })
  extrude.translate(0, 0, -0.83)
  return extrude
}

function createGreenhouseGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(1.0, 0.98)
  shape.lineTo(0.28, 1.54)
  shape.quadraticCurveTo(0.14, 1.59, -0.05, 1.59)
  shape.lineTo(-1.18, 1.57)
  shape.quadraticCurveTo(-1.38, 1.56, -1.58, 1.46)
  shape.lineTo(-1.92, 1.02)
  shape.lineTo(1.0, 0.98)

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: 1.36,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 18,
  })
  extrude.translate(0, 0, -0.68)
  return extrude
}

function makePartMat(
  color: number,
  metalness: number,
  roughness: number,
  emissive = 0x000000,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    emissive,
    emissiveIntensity: 0.0,
    userData: { baseColorHex: color },
  })
}

function registerPartGroup(
  binding: PartVisualBinding,
  group: THREE.Object3D,
  explodeOffset: THREE.Vector3,
): void {
  const assembled = group.position.clone()
  const exploded = assembled.clone().add(explodeOffset)
  group.userData = {
    ...group.userData,
    partId: binding.id,
    partName: binding.name,
    assembledPosition: assembled.clone(),
    explodedPosition: exploded.clone(),
  }
  binding.movableEntries.push({
    obj: group,
    assembledPosition: assembled,
    explodedPosition: exploded,
  })
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (child.userData.partId === undefined) {
        tagMeshPart(child, binding.id, binding.name)
      }
      binding.pickMeshes.push(child)
    } else if (child instanceof THREE.LineSegments) {
      binding.edges.push(child)
    }
  })
}

export function buildVehicleDigitalTwin(): VehicleRig {
  const root = new THREE.Group()

  const shellMatLower = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    metalness: 0.35,
    roughness: 0.22,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const shellMatUpper = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.25,
    roughness: 0.14,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  })

  const shellEdges: THREE.LineSegments[] = []
  const lowerShellGroup = new THREE.Group()
  const lowerBodyGeom = createLowerBodyGeometry()
  lowerShellGroup.add(new THREE.Mesh(lowerBodyGeom, shellMatLower))
  shellEdges.push(addWireframeOverlay(lowerShellGroup, lowerBodyGeom, 0x64748b, 0.45, 14))
  root.add(lowerShellGroup)

  const upperShellGroup = new THREE.Group()
  const upperBodyGeom = createGreenhouseGeometry()
  upperShellGroup.add(new THREE.Mesh(upperBodyGeom, shellMatUpper))
  shellEdges.push(addWireframeOverlay(upperShellGroup, upperBodyGeom, 0x94a3b8, 0.50, 14))
  root.add(upperShellGroup)

  const shellMovableEntries: PartMovableEntry[] = [
    {
      obj: lowerShellGroup,
      assembledPosition: new THREE.Vector3(0, 0, 0),
      explodedPosition: new THREE.Vector3(0, 0.34, 0),
    },
    {
      obj: upperShellGroup,
      assembledPosition: new THREE.Vector3(0, 0, 0),
      explodedPosition: new THREE.Vector3(0, 0.68, 0),
    },
  ]

  const initBinding = (
    id: PartId,
    name: string,
    anchorLocal: THREE.Vector3,
  ): PartVisualBinding => ({
    id,
    name,
    anchorLocal,
    pickMeshes: [],
    edges: [],
    solidMaterials: [],
    movableEntries: [],
  })

  // 1. HV Skateboard Battery Pack (16 shader modules + aluminum skid tray)
  const batteryGroup = new THREE.Group()
  root.add(batteryGroup)
  const batteryMat = makePartMat(0x262e3a, 0.78, 0.36)
  const batteryFloorMat = makePartMat(0x171c24, 0.65, 0.45)
  const batteryBinding = initBinding(
    'battery_pack',
    'HV Skateboard Battery Pack',
    new THREE.Vector3(0.0, 0.34, 0.0),
  )
  batteryBinding.solidMaterials.push(batteryMat, batteryFloorMat)

  const trayFloorGeom = new THREE.BoxGeometry(2.04, 0.025, 1.24)
  const trayFloor = new THREE.Mesh(trayFloorGeom, batteryFloorMat)
  trayFloor.position.set(0, 0.2, 0)
  batteryGroup.add(trayFloor)
  addWireframeOverlay(trayFloor, trayFloorGeom, 0x3b4758, 0.65, 20)

  const sideRailGeom = new THREE.BoxGeometry(2.08, 0.145, 0.05)
  for (const zPos of [-0.645, 0.645]) {
    const rail = new THREE.Mesh(sideRailGeom, batteryMat)
    rail.position.set(0, 0.265, zPos)
    batteryGroup.add(rail)
    addWireframeOverlay(rail, sideRailGeom, 0x475569, 0.6, 20)
  }

  const endBeamGeom = new THREE.BoxGeometry(0.06, 0.145, 1.34)
  for (const xPos of [-1.01, 1.01]) {
    const beam = new THREE.Mesh(endBeamGeom, batteryMat)
    beam.position.set(xPos, 0.265, 0)
    batteryGroup.add(beam)
    addWireframeOverlay(beam, endBeamGeom, 0x475569, 0.6, 20)
  }

  const spineGeom = new THREE.BoxGeometry(1.96, 0.125, 0.045)
  batteryGroup.add(new THREE.Mesh(spineGeom, batteryMat).translateY(0.265))

  const moduleMeshes: THREE.Mesh[] = []
  const moduleMaterials: THREE.ShaderMaterial[] = []
  const moduleHighlightEdges: THREE.LineSegments[] = []

  const moduleGeom = new THREE.BoxGeometry(0.205, 0.105, 0.52)
  const startX = -0.805
  const pitchX = 0.23
  const rowZ = [-0.31, 0.31]

  for (let idx = 0; idx < NUM_BATTERY_MODULES; idx++) {
    const row = Math.floor(idx / 8)
    const col = idx % 8
    const modMat = createThermalModuleMaterial(25.0)
    const modMesh = new THREE.Mesh(moduleGeom, modMat)
    modMesh.position.set(startX + col * pitchX, 0.27, rowZ[row])
    tagMeshPart(modMesh, 'battery_pack', 'HV Skateboard Battery Pack', idx)
    batteryGroup.add(modMesh)

    const highlight = addWireframeOverlay(modMesh, moduleGeom, 0xe6edf3, 0.32, 20)
    moduleMeshes.push(modMesh)
    moduleMaterials.push(modMat)
    moduleHighlightEdges.push(highlight)
  }
  registerPartGroup(batteryBinding, batteryGroup, new THREE.Vector3(0, -0.18, 0))

  // 2. Battery Management System (Front battery bulkhead + LED status strip)
  const bmsGroup = new THREE.Group()
  bmsGroup.position.set(0.94, 0.39, 0.0)
  root.add(bmsGroup)
  const bmsMat = makePartMat(0x232d3b, 0.72, 0.34, 0x38bdf8)
  const bmsLedMat = makePartMat(0x38bdf8, 0.25, 0.25, 0x38bdf8)
  bmsLedMat.emissiveIntensity = 0.65
  const bmsHdrMat = makePartMat(0x171c24, 0.6, 0.4)
  const bmsBoxGeom = new THREE.BoxGeometry(0.18, 0.075, 0.38)
  bmsGroup.add(new THREE.Mesh(bmsBoxGeom, bmsMat))
  addWireframeOverlay(bmsGroup, bmsBoxGeom, 0x38bdf8, 0.55, 20)
  const ledStripGeom = new THREE.BoxGeometry(0.02, 0.014, 0.26)
  const ledMesh = new THREE.Mesh(ledStripGeom, bmsLedMat)
  ledMesh.position.set(0.09, 0.02, 0)
  bmsGroup.add(ledMesh)
  const hdrGeom = new THREE.BoxGeometry(0.04, 0.035, 0.07)
  for (const zOff of [-0.12, 0.12]) {
    const hdr = new THREE.Mesh(hdrGeom, bmsHdrMat)
    hdr.position.set(-0.08, 0.01, zOff)
    bmsGroup.add(hdr)
  }
  const bmsBinding = initBinding(
    'bms_controller',
    'Battery Management System (BMS)',
    bmsGroup.position.clone(),
  )
  bmsBinding.solidMaterials.push(bmsMat, bmsHdrMat)
  registerPartGroup(bmsBinding, bmsGroup, new THREE.Vector3(-0.06, 0.26, 0.0))

  // 3. On-Board Charger & Port Housing (Rear quarter)
  const obcGroup = new THREE.Group()
  obcGroup.position.set(-1.18, 0.62, -0.34)
  root.add(obcGroup)
  const obcMat = makePartMat(0x283240, 0.76, 0.34, 0x38bdf8)
  const obcPortMat = makePartMat(0x1a2029, 0.65, 0.42)
  const obcGeom = new THREE.BoxGeometry(0.32, 0.10, 0.26)
  obcGroup.add(new THREE.Mesh(obcGeom, obcMat))
  addWireframeOverlay(obcGroup, obcGeom, 0x64748b, 0.55, 20)
  const portGeom = new THREE.CylinderGeometry(0.045, 0.045, 0.18, 16)
  portGeom.rotateX(Math.PI / 2)
  const portMesh = new THREE.Mesh(portGeom, obcPortMat)
  portMesh.position.set(-0.18, 0.08, -0.34)
  obcGroup.add(portMesh)
  addWireframeOverlay(portMesh, portGeom, 0x38bdf8, 0.55, 22)
  const obcBinding = initBinding(
    'obc_charger',
    'On-Board Charger (OBC)',
    obcGroup.position.clone(),
  )
  obcBinding.solidMaterials.push(obcMat, obcPortMat)
  registerPartGroup(obcBinding, obcGroup, new THREE.Vector3(-0.24, 0.30, -0.32))

  // 4. Traction Inverter (Finned housing over front axle)
  const inverterGroup = new THREE.Group()
  inverterGroup.position.set(1.25, 0.58, 0.0)
  root.add(inverterGroup)
  const invMat = makePartMat(0x2d3748, 0.80, 0.30, 0x38bdf8)
  const invFinMat = makePartMat(0x64748b, 0.85, 0.25)
  const inverterGeom = new THREE.BoxGeometry(0.36, 0.12, 0.40)
  inverterGroup.add(new THREE.Mesh(inverterGeom, invMat))
  addWireframeOverlay(inverterGroup, inverterGeom, 0x94a3b8, 0.65, 20)
  const finTopGeom = new THREE.BoxGeometry(0.34, 0.018, 0.016)
  for (let f = -5; f <= 5; f++) {
    const fin = new THREE.Mesh(finTopGeom, invFinMat)
    fin.position.set(0, 0.07, f * 0.032)
    inverterGroup.add(fin)
  }
  const invBinding = initBinding(
    'traction_inverter',
    'Traction Inverter',
    inverterGroup.position.clone(),
  )
  invBinding.solidMaterials.push(invMat, invFinMat)
  registerPartGroup(invBinding, inverterGroup, new THREE.Vector3(0.12, 0.38, 0.0))

  // 5. HV-to-12V DC-DC Converter (Compact finned unit beside inverter)
  const dcdcGroup = new THREE.Group()
  dcdcGroup.position.set(1.20, 0.54, 0.34)
  root.add(dcdcGroup)
  const dcdcMat = makePartMat(0x263140, 0.78, 0.34, 0x38bdf8)
  const dcdcFinMat = makePartMat(0x64748b, 0.8, 0.3)
  const dcdcGeom = new THREE.BoxGeometry(0.24, 0.085, 0.18)
  dcdcGroup.add(new THREE.Mesh(dcdcGeom, dcdcMat))
  addWireframeOverlay(dcdcGroup, dcdcGeom, 0x64748b, 0.6, 20)
  const dcdcFinGeom = new THREE.BoxGeometry(0.22, 0.012, 0.012)
  for (let f = -3; f <= 3; f++) {
    const fin = new THREE.Mesh(dcdcFinGeom, dcdcFinMat)
    fin.position.set(0, 0.048, f * 0.022)
    dcdcGroup.add(fin)
  }
  const dcdcBinding = initBinding(
    'dcdc_converter',
    'HV-to-12V DC-DC Converter',
    dcdcGroup.position.clone(),
  )
  dcdcBinding.solidMaterials.push(dcdcMat, dcdcFinMat)
  registerPartGroup(dcdcBinding, dcdcGroup, new THREE.Vector3(0.08, 0.28, 0.34))

  // 6. HV Busbar Harness (Pack <-> Inverter <-> Motor <-> OBC + directional flow pulses)
  const busbarGroup = new THREE.Group()
  root.add(busbarGroup)
  const copperBusbarMat = makePartMat(0xd97706, 0.85, 0.25, 0xf59e0b)
  const energyFlowMaterials: THREE.ShaderMaterial[] = []
  const busbarPaths: THREE.Vector3[][] = [
    [
      new THREE.Vector3(0.96, 0.28, -0.14),
      new THREE.Vector3(1.08, 0.36, -0.14),
      new THREE.Vector3(1.16, 0.52, -0.11),
      new THREE.Vector3(1.25, 0.54, -0.09),
    ],
    [
      new THREE.Vector3(0.96, 0.28, 0.14),
      new THREE.Vector3(1.08, 0.36, 0.14),
      new THREE.Vector3(1.16, 0.52, 0.11),
      new THREE.Vector3(1.25, 0.54, 0.09),
    ],
    [
      new THREE.Vector3(1.25, 0.52, -0.08),
      new THREE.Vector3(1.28, 0.44, -0.06),
      new THREE.Vector3(1.29, 0.36, -0.04),
    ],
    [
      new THREE.Vector3(-0.96, 0.28, -0.18),
      new THREE.Vector3(-1.08, 0.44, -0.26),
      new THREE.Vector3(-1.18, 0.59, -0.32),
    ],
  ]
  for (const pts of busbarPaths) {
    const curve = new THREE.CatmullRomCurve3(pts)
    const copperGeom = new THREE.TubeGeometry(curve, 32, 0.015, 10, false)
    busbarGroup.add(new THREE.Mesh(copperGeom, copperBusbarMat))

    const flowGeom = new THREE.TubeGeometry(curve, 36, 0.021, 10, false)
    const flowMat = createEnergyFlowMaterial()
    const flowMesh = new THREE.Mesh(flowGeom, flowMat)
    tagMeshPart(flowMesh, 'hv_busbar_harness', 'HV Orange Busbar Harness')
    busbarGroup.add(flowMesh)
    energyFlowMaterials.push(flowMat)
  }
  const busbarBinding = initBinding(
    'hv_busbar_harness',
    'HV Orange Busbar Harness',
    new THREE.Vector3(1.05, 0.42, -0.12),
  )
  busbarBinding.solidMaterials.push(copperBusbarMat)
  registerPartGroup(busbarBinding, busbarGroup, new THREE.Vector3(0.0, 0.14, 0.0))

  // 7. PMSM Stator & Reduction Differential (Between front hubs + rear beam)
  const motorHousingMat = makePartMat(0x323b49, 0.82, 0.32, 0x38bdf8)
  const motorCopperMat = makePartMat(0xb45309, 0.82, 0.28, 0xf59e0b)
  const motorGearboxMat = makePartMat(0x1b222c, 0.75, 0.4)
  const motorAxleMat = makePartMat(0x64748b, 0.86, 0.24)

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

  const motorBinding = initBinding(
    'pmsm_motor',
    'PMSM Stator & Gearbox',
    frontMotorGroup.position.clone(),
  )
  motorBinding.solidMaterials.push(motorHousingMat, motorCopperMat, motorGearboxMat, motorAxleMat)
  registerPartGroup(motorBinding, frontMotorGroup, new THREE.Vector3(0.20, -0.05, 0.0))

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
  const coolantFlowMaterials: THREE.ShaderMaterial[] = []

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
  tagMeshPart(coolantFlowMesh, 'cooling_loop', 'Thermal Cooling Loop & Chiller')
  coolingGroup.add(coolantFlowMesh)
  coolingLiquidObjects.push(coolantFlowMesh)
  coolantFlowMaterials.push(coolantFlowMat)

  const coolingBinding = initBinding(
    'cooling_loop',
    'Thermal Cooling Loop & Chiller',
    new THREE.Vector3(1.72, 0.48, 0.08),
  )
  coolingBinding.solidMaterials.push(coolingBodyMat)
  registerPartGroup(coolingBinding, coolingGroup, new THREE.Vector3(0.36, 0.14, 0.0))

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
  const hvacBinding = initBinding(
    'hvac_heat_pump',
    'Cabin HVAC Heat Pump',
    hvacGroup.position.clone(),
  )
  hvacBinding.solidMaterials.push(hvacMat)
  registerPartGroup(hvacBinding, hvacGroup, new THREE.Vector3(0.06, 0.32, -0.36))

  // 10. Regen + Hydraulic Brakes, 11. Suspension Struts + Control Arms, 12. Tyres & Hubs
  const brakeRotorMat = makePartMat(0x475569, 0.88, 0.28, 0xef4444)
  const brakeCaliperMat = makePartMat(0x334155, 0.55, 0.4, 0xf59e0b)
  const strutDamperMat = makePartMat(0x1f2733, 0.72, 0.42)
  const strutSpringMat = makePartMat(0x38bdf8, 0.65, 0.35, 0x38bdf8)
  const tireMat = makePartMat(0x11151b, 0.08, 0.85, 0xf59e0b)
  const alloyMat = makePartMat(0x64748b, 0.86, 0.24, 0x38bdf8)

  const cornerSpecs: Array<{ x: number; z: number; side: number }> = [
    { x: 1.29, z: 0.79, side: 1 },
    { x: 1.29, z: -0.79, side: -1 },
    { x: -1.29, z: 0.79, side: 1 },
    { x: -1.29, z: -0.79, side: -1 },
  ]

  const brakeBinding = initBinding(
    'brake_system',
    'Regen + Hydraulic Brakes',
    new THREE.Vector3(1.29, WHEEL_RADIUS_M, 0.72),
  )
  brakeBinding.solidMaterials.push(brakeRotorMat, brakeCaliperMat)

  const strutBinding = initBinding(
    'suspension_struts',
    'MacPherson / Multi-Link Struts',
    new THREE.Vector3(1.29, 0.56, 0.62),
  )
  strutBinding.solidMaterials.push(strutDamperMat, strutSpringMat)

  const wheelBinding = initBinding(
    'tyres_hubs',
    'Tyres & Wheel Hubs',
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
  const spokeGeom = new THREE.BoxGeometry(0.022, 0.165, 0.018)

  const rotorGeom = new THREE.CylinderGeometry(0.165, 0.165, 0.024, 24)
  rotorGeom.rotateX(Math.PI / 2)
  const caliperGeom = new THREE.BoxGeometry(0.085, 0.11, 0.055)
  const damperRodGeom = new THREE.CylinderGeometry(0.018, 0.018, 0.40, 12)
  const coilRingGeom = new THREE.TorusGeometry(0.044, 0.009, 8, 20)
  coilRingGeom.rotateX(Math.PI / 2)
  const controlArmGeom = new THREE.BoxGeometry(0.14, 0.024, 0.34)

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
    registerPartGroup(brakeBinding, cornerBrake, new THREE.Vector3(0, 0, spec.side * 0.18))

    // 11. Suspension strut + coil spring + control arm
    const cornerStrutWrap = new THREE.Group()
    cornerStrutWrap.position.set(spec.x, 0.56, spec.z - spec.side * 0.16)
    const oscGroup = new THREE.Group()
    oscGroup.rotation.z = spec.x > 0 ? 0.12 : -0.08
    oscGroup.add(new THREE.Mesh(damperRodGeom, strutDamperMat))
    for (let c = 0; c < 6; c++) {
      const coil = new THREE.Mesh(coilRingGeom, strutSpringMat)
      coil.position.y = -0.09 + c * 0.040
      oscGroup.add(coil)
    }
    const armMesh = new THREE.Mesh(controlArmGeom, strutDamperMat)
    armMesh.position.set(0, -0.20, -spec.side * 0.14)
    oscGroup.add(armMesh)
    addWireframeOverlay(
      oscGroup,
      new THREE.CylinderGeometry(0.052, 0.052, 0.28, 12),
      0x475569,
      0.42,
      24,
    )
    cornerStrutWrap.add(oscGroup)
    root.add(cornerStrutWrap)
    strutDynamicGroups.push({ group: oscGroup, baseY: 0 })
    registerPartGroup(strutBinding, cornerStrutWrap, new THREE.Vector3(0, 0.14, spec.side * 0.10))

    // 12. Tyre & Alloy Hub
    const cornerWheelMount = new THREE.Group()
    cornerWheelMount.position.set(spec.x, WHEEL_RADIUS_M, spec.z)
    const spinGroup = new THREE.Group()
    spinGroup.add(new THREE.Mesh(tireGeom, tireMat))
    spinGroup.add(new THREE.Mesh(rimGeom, alloyMat))
    const hubMesh = new THREE.Mesh(hubGeom, alloyMat)
    hubMesh.position.z = spec.side * 0.03
    spinGroup.add(hubMesh)
    for (let s = 0; s < 5; s++) {
      const baseAngle = (s * Math.PI * 2) / 5
      for (const offset of [-0.14, 0.14]) {
        const spoke = new THREE.Mesh(spokeGeom, alloyMat)
        const angle = baseAngle + offset
        spoke.position.set(Math.sin(angle) * 0.125, Math.cos(angle) * 0.125, spec.side * 0.075)
        spoke.rotation.z = -angle
        spinGroup.add(spoke)
      }
    }
    addWireframeOverlay(spinGroup, tireGeom, 0x334155, 0.38, 28)
    cornerWheelMount.add(spinGroup)
    root.add(cornerWheelMount)
    wheelSpinGroups.push(spinGroup)
    registerPartGroup(wheelBinding, cornerWheelMount, new THREE.Vector3(0, 0, spec.side * 0.36))
  }

  const parts: Record<PartId, PartVisualBinding> = {
    battery_pack: batteryBinding,
    bms_controller: bmsBinding,
    obc_charger: obcBinding,
    traction_inverter: invBinding,
    dcdc_converter: dcdcBinding,
    hv_busbar_harness: busbarBinding,
    pmsm_motor: motorBinding,
    cooling_loop: coolingBinding,
    hvac_heat_pump: hvacBinding,
    brake_system: brakeBinding,
    suspension_struts: strutBinding,
    tyres_hubs: wheelBinding,
  }

  const pickableMeshes: THREE.Mesh[] = []
  for (const partId of Object.keys(parts) as PartId[]) {
    pickableMeshes.push(...parts[partId].pickMeshes)
  }

  return {
    root,
    moduleMeshes,
    moduleMaterials,
    moduleHighlightEdges,
    wheelSpinGroups,
    shellMaterials: [shellMatLower, shellMatUpper],
    shellEdges,
    shellMovableEntries,
    energyFlowMaterials,
    parts,
    pickableMeshes,
    specHooks: {
      bmsLedMat,
      brakeRotorMat,
      brakeCaliperMat,
      coolingLiquidObjects,
      coolingBodyMat,
      coolantFlowMaterials,
      strutSpringMat,
      strutDynamicGroups,
      tireMat,
      alloyMat,
      inverterBodyMat: invMat,
      batteryRailMat: batteryMat,
    },
  }
}
