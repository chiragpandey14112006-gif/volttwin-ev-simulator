import * as THREE from 'three'
import { createEnergyFlowMaterial } from '../thermalShader'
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
import { makeGlazingPartMat, makePartMat } from '../vehicle/materials'
import type { PartVisualBinding } from '../vehicle/types'

export interface PowerElectronicsBuildResult {
  invBinding: PartVisualBinding
  obcBinding: PartVisualBinding
  dcdcBinding: PartVisualBinding
  pduBinding: PartVisualBinding
  busbarBinding: PartVisualBinding
  inverterBodyMat: THREE.MeshStandardMaterial
  energyFlowMaterials: THREE.ShaderMaterial[]
}

const PE_SUBSYSTEM = 'Power Electronics'

function makePerPartMetals() {
  return {
    boltMat: makePartMat(0x9aa6b8, 0.94, 0.22, 0x000000, 1.5),
    copperBusMat: makePartMat(0xc9641a, 0.94, 0.18, 0xf59e0b, 1.55),
    hvOrangeMat: makePartMat(0xea580c, 0.44, 0.4, 0xf59e0b, 1.15),
    pcbGreenMat: makePartMat(0x0f5132, 0.24, 0.44, 0x10b981, 0.95),
    siliconPkgMat: makePartMat(0x141820, 0.35, 0.55),
    ceramicAlNMat: makePartMat(0xdce3ec, 0.2, 0.32, 0x000000, 1.15),
    connectorBootMat: makePartMat(0x12161d, 0.3, 0.68),
    aluFinMat: makePartMat(0x7c8798, 0.92, 0.2, 0x000000, 1.55),
  }
}

interface SharedHvConnectorGeoms {
  flange: THREE.BoxGeometry
  cornerBolt: THREE.CylinderGeometry
  barrel: THREE.CylinderGeometry
  lockRing: THREE.TorusGeometry
  boot: THREE.CylinderGeometry
}

function createSharedHvConnectorGeoms(): SharedHvConnectorGeoms {
  return {
    flange: new THREE.BoxGeometry(0.056, 0.01, 0.056),
    cornerBolt: new THREE.CylinderGeometry(0.0045, 0.0045, 0.014, 6),
    barrel: new THREE.CylinderGeometry(0.019, 0.021, 0.036, 14),
    lockRing: new THREE.TorusGeometry(0.02, 0.004, 8, 16),
    boot: new THREE.CylinderGeometry(0.014, 0.018, 0.024, 12),
  }
}

function addFlangedHvConnector(
  parent: THREE.Object3D,
  position: THREE.Vector3,
  tangentDir: THREE.Vector3,
  collarMat: THREE.Material,
  flangeMat: THREE.Material,
  bootMat: THREE.Material,
  geoms: SharedHvConnectorGeoms,
): void {
  const connGroup = new THREE.Group()
  connGroup.position.copy(position)
  const axis = tangentDir.clone().normalize()
  connGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis)

  // Machined 4-bolt flange mounting plate + instanced hex bolts
  const flange = new THREE.Mesh(geoms.flange, flangeMat)
  connGroup.add(flange)

  const boltsInst = createInstancedGeometryMesh(geoms.cornerBolt, flangeMat, [
    { position: [-0.02, 0.003, -0.02] },
    { position: [-0.02, 0.003, 0.02] },
    { position: [0.02, 0.003, -0.02] },
    { position: [0.02, 0.003, 0.02] },
  ])
  boltsInst.userData.skipPick = true
  connGroup.add(boltsInst)

  // Keyed orange industrial interlock barrel + strain-relief boot
  const barrel = new THREE.Mesh(geoms.barrel, collarMat)
  barrel.position.y = 0.022
  connGroup.add(barrel)

  const lockRing = new THREE.Mesh(geoms.lockRing, flangeMat)
  lockRing.rotation.x = Math.PI / 2
  lockRing.position.y = 0.026
  connGroup.add(lockRing)

  const boot = new THREE.Mesh(geoms.boot, bootMat)
  boot.position.y = 0.048
  connGroup.add(boot)

  parent.add(connGroup)
}

export function buildPowerElectronicsAssembly(root: THREE.Group): PowerElectronicsBuildResult {
  // =========================================================================
  // 1. SiC TRACTION INVERTER (Finned Cast Heatsink + Removable Cover + 6-Pack + Caps)
  // =========================================================================
  const inverterGroup = new THREE.Group()
  inverterGroup.position.set(1.25, 0.59, 0.0)
  root.add(inverterGroup)

  const invPalette = makePerPartMetals()
  const inverterBodyMat = makePartMat(0x2d3748, 0.85, 0.26, 0x38bdf8, 1.4)
  const invCoverGlazingMat = makeGlazingPartMat(0x121a24, 0.22)
  const capBankMat = makePartMat(0x1a2230, 0.42, 0.5)

  // Base cast-aluminum tub + heatsink fin array underneath and on flanks
  const invBaseGeom = new THREE.BoxGeometry(0.36, 0.056, 0.4)
  const invBaseTub = new THREE.Mesh(invBaseGeom, inverterBodyMat)
  invBaseTub.position.set(0, -0.026, 0)
  inverterGroup.add(invBaseTub)
  addWireframeOverlay(invBaseTub, invBaseGeom, 0x94a3b8, 0.55, 20)

  const underFinGeom = new THREE.BoxGeometry(0.34, 0.022, 0.01)
  const underFinTransforms: InstanceTransform[] = []
  for (let f = -7; f <= 7; f++) {
    underFinTransforms.push({ position: [0, -0.064, f * 0.024] })
  }
  const underFinsInst = createInstancedGeometryMesh(
    underFinGeom,
    invPalette.aluFinMat,
    underFinTransforms,
  )
  underFinsInst.userData.skipPick = true
  inverterGroup.add(underFinsInst)

  // Twin side coolant barb ports
  const barbGeom = new THREE.CylinderGeometry(0.013, 0.013, 0.048, 12)
  barbGeom.rotateZ(Math.PI / 2)
  for (const bz of [-0.14, 0.14]) {
    const barb = new THREE.Mesh(barbGeom, invPalette.aluFinMat)
    barb.position.set(0.195, -0.026, bz)
    inverterGroup.add(barb)
  }

  // 1A. 3x IGBT / SiC MOSFET Half-Bridge Power Modules + U/V/W AC Copper Terminal Blades
  const invPowerStageGroup = new THREE.Group()
  inverterGroup.add(invPowerStageGroup)

  const substrateGeom = new THREE.BoxGeometry(0.095, 0.014, 0.105)
  const diePadGeom = new THREE.BoxGeometry(0.032, 0.006, 0.034)
  const phaseBladeGeom = new THREE.BoxGeometry(0.022, 0.042, 0.038)
  for (let phase = -1; phase <= 1; phase++) {
    const pz = phase * 0.12
    const sub = new THREE.Mesh(substrateGeom, invPalette.ceramicAlNMat)
    sub.position.set(0.035, 0.009, pz)
    invPowerStageGroup.add(sub)
    addWireframeOverlay(sub, substrateGeom, 0x94a3b8, 0.45, 20)

    for (const dx of [-0.02, 0.02]) {
      const die = new THREE.Mesh(diePadGeom, invPalette.copperBusMat)
      die.position.set(0.035 + dx, 0.018, pz)
      invPowerStageGroup.add(die)
    }
    const blade = new THREE.Mesh(phaseBladeGeom, invPalette.copperBusMat)
    blade.position.set(0.105, 0.002, pz)
    invPowerStageGroup.add(blade)
  }

  // 1B. DC-Link Film Capacitor Bank + Laminated +/- Copper Busbars
  const invCapBankGroup = new THREE.Group()
  inverterGroup.add(invCapBankGroup)

  const capGeom = new THREE.BoxGeometry(0.105, 0.048, 0.34)
  const capBank = new THREE.Mesh(capGeom, capBankMat)
  capBank.position.set(-0.095, 0.024, 0)
  invCapBankGroup.add(capBank)
  addWireframeOverlay(capBank, capGeom, 0x64748b, 0.52, 20)

  const dcBusPlateGeom = new THREE.BoxGeometry(0.048, 0.006, 0.33)
  for (const offsetY of [0.024, 0.034]) {
    const busPlate = new THREE.Mesh(dcBusPlateGeom, invPalette.copperBusMat)
    busPlate.position.set(-0.02, offsetY, 0)
    invCapBankGroup.add(busPlate)
  }

  // 1C. Isolated Gate Driver Control PCB seated above power modules
  const invDriverPcbGroup = new THREE.Group()
  inverterGroup.add(invDriverPcbGroup)

  const drvPcb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.008, 0.34), invPalette.pcbGreenMat)
  drvPcb.position.set(0, 0.056, 0)
  invDriverPcbGroup.add(drvPcb)
  for (const zIc of [-0.11, -0.055, 0.0, 0.055, 0.11]) {
    const drvIc = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.009, 0.024), invPalette.siliconPkgMat)
    drvIc.position.set(0.03, 0.064, zIc)
    invDriverPcbGroup.add(drvIc)
  }

  // 1D. Removable Bolted Finned Cover Lid + 12 Instanced Hex Bolts
  const invCoverGroup = new THREE.Group()
  inverterGroup.add(invCoverGroup)

  const invRimL = new THREE.BoxGeometry(0.365, 0.022, 0.036)
  for (const zRim of [-0.184, 0.184]) {
    const rim = new THREE.Mesh(invRimL, invPalette.aluFinMat)
    rim.position.set(0, 0.072, zRim)
    invCoverGroup.add(rim)
  }
  const invRimS = new THREE.BoxGeometry(0.036, 0.022, 0.334)
  for (const xRim of [-0.165, 0.165]) {
    const rim = new THREE.Mesh(invRimS, invPalette.aluFinMat)
    rim.position.set(xRim, 0.072, 0)
    invCoverGroup.add(rim)
  }

  const invCoverWindow = new THREE.Mesh(new THREE.BoxGeometry(0.296, 0.01, 0.334), invCoverGlazingMat)
  invCoverWindow.position.set(0, 0.076, 0)
  invCoverGroup.add(invCoverWindow)

  const invTopFinGeom = new THREE.BoxGeometry(0.33, 0.014, 0.012)
  const invTopFinTransforms: InstanceTransform[] = []
  for (let f = -5; f <= 5; f++) {
    invTopFinTransforms.push({ position: [0, 0.088, f * 0.03] })
  }
  const invTopFinsInst = createInstancedGeometryMesh(
    invTopFinGeom,
    invPalette.aluFinMat,
    invTopFinTransforms,
  )
  invTopFinsInst.userData.skipPick = true
  invCoverGroup.add(invTopFinsInst)

  const invBoltPositions: Array<[number, number, number]> = []
  for (const bx of [-0.162, -0.055, 0.055, 0.162]) {
    invBoltPositions.push([bx, 0.087, -0.184], [bx, 0.087, 0.184])
  }
  for (const bz of [-0.075, 0.075]) {
    invBoltPositions.push([-0.165, 0.087, bz], [0.165, 0.087, bz])
  }
  const invBolts = createInstancedHexFasteners(invBoltPositions, invPalette.boltMat, 0.0085, 0.011)
  invBolts.userData.skipPick = true
  invCoverGroup.add(invBolts)

  const invBinding = createPartBinding(
    'traction_inverter',
    'SiC Traction Inverter',
    'powertrain_drive',
    true,
    inverterGroup.position.clone(),
  )
  invBinding.solidMaterials.push(
    inverterBodyMat,
    invPalette.aluFinMat,
    invPalette.boltMat,
    invCoverGlazingMat,
    capBankMat,
    invPalette.copperBusMat,
    invPalette.ceramicAlNMat,
    invPalette.pcbGreenMat,
    invPalette.siliconPkgMat,
  )

  tagSubAssembly(invCapBankGroup, {
    partId: 'traction_inverter',
    partName: 'SiC Traction Inverter',
    category: 'powertrain_drive',
    subsystem: PE_SUBSYSTEM,
    subComponentName: 'DC-Link Film Capacitor Bank',
    explodeVector: new THREE.Vector3(-0.07, 0.09, 0.0),
  })
  tagSubAssembly(invPowerStageGroup, {
    partId: 'traction_inverter',
    partName: 'SiC Traction Inverter',
    category: 'powertrain_drive',
    subsystem: PE_SUBSYSTEM,
    subComponentName: 'IGBT / SiC MOSFET 6-Pack Power Modules',
    explodeVector: new THREE.Vector3(0.05, 0.11, 0.0),
  })
  tagSubAssembly(invDriverPcbGroup, {
    partId: 'traction_inverter',
    partName: 'SiC Traction Inverter',
    category: 'powertrain_drive',
    subsystem: PE_SUBSYSTEM,
    subComponentName: 'Isolated Gate Driver Control PCB',
    explodeVector: new THREE.Vector3(0, 0.2, 0.0),
  })
  tagSubAssembly(invCoverGroup, {
    partId: 'traction_inverter',
    partName: 'SiC Traction Inverter',
    category: 'powertrain_drive',
    subsystem: PE_SUBSYSTEM,
    subComponentName: 'Removable Finned Inverter Cover',
    explodeVector: new THREE.Vector3(0, 0.32, 0.0),
  })

  registerPartGroup(
    invBinding,
    inverterGroup,
    new THREE.Vector3(0.12, 0.38, 0.0),
    'front_axle',
    0,
    0,
    PE_SUBSYSTEM,
    'SiC Inverter Cast-Al Finned Heatsink',
  )
  appendSubLocalExplode(invBinding, invCapBankGroup, new THREE.Vector3(-0.07, 0.09, 0.0))
  appendSubLocalExplode(invBinding, invPowerStageGroup, new THREE.Vector3(0.05, 0.11, 0.0))
  appendSubLocalExplode(invBinding, invDriverPcbGroup, new THREE.Vector3(0, 0.2, 0.0))
  appendSubLocalExplode(invBinding, invCoverGroup, new THREE.Vector3(0, 0.32, 0.0))

  // =========================================================================
  // 2. ON-BOARD AC CHARGER (OBC)
  // =========================================================================
  const obcGroup = new THREE.Group()
  obcGroup.position.set(-1.18, 0.62, -0.34)
  root.add(obcGroup)

  const obcPalette = makePerPartMetals()
  const obcMat = makePartMat(0x283240, 0.78, 0.32, 0x38bdf8, 1.35)
  const obcPortMat = makePartMat(0x1a2029, 0.65, 0.42)
  const obcGlazingMat = makeGlazingPartMat(0x151e2b, 0.26)

  const obcBaseGeom = new THREE.BoxGeometry(0.32, 0.082, 0.26)
  const obcBase = new THREE.Mesh(obcBaseGeom, obcMat)
  obcGroup.add(obcBase)
  addWireframeOverlay(obcBase, obcBaseGeom, 0x64748b, 0.55, 20)

  const obcMagneticsSub = new THREE.Group()
  const obcChokeGeom = new THREE.TorusGeometry(0.036, 0.013, 10, 18)
  obcChokeGeom.rotateX(Math.PI / 2)
  for (const cz of [-0.06, 0.06]) {
    const choke = new THREE.Mesh(obcChokeGeom, obcPalette.copperBusMat)
    choke.position.set(0.055, 0.044, cz)
    obcMagneticsSub.add(choke)
  }
  const obcXfmr = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.028, 0.12), obcPalette.siliconPkgMat)
  obcXfmr.position.set(-0.06, 0.042, 0)
  obcMagneticsSub.add(obcXfmr)
  obcGroup.add(obcMagneticsSub)

  const portGeom = new THREE.CylinderGeometry(0.044, 0.044, 0.17, 16)
  portGeom.rotateX(Math.PI / 2)
  const portMesh = new THREE.Mesh(portGeom, obcPortMat)
  portMesh.position.set(-0.18, 0.08, -0.34)
  obcGroup.add(portMesh)
  addWireframeOverlay(portMesh, portGeom, 0x38bdf8, 0.55, 22)

  const obcCoverGroup = new THREE.Group()
  const obcCover = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.016, 0.25), obcGlazingMat)
  obcCover.position.set(0, 0.062, 0)
  obcCoverGroup.add(obcCover)
  const obcFinGeom = new THREE.BoxGeometry(0.28, 0.01, 0.012)
  const obcFinTransforms: InstanceTransform[] = []
  for (let f = -3; f <= 3; f++) {
    obcFinTransforms.push({ position: [0, 0.074, f * 0.032] })
  }
  const obcFinsInst = createInstancedGeometryMesh(
    obcFinGeom,
    obcPalette.aluFinMat,
    obcFinTransforms,
  )
  obcFinsInst.userData.skipPick = true
  obcCoverGroup.add(obcFinsInst)
  obcGroup.add(obcCoverGroup)

  const obcBinding = createPartBinding(
    'obc_charger',
    'On-Board Charger (OBC)',
    'energy_charging',
    true,
    obcGroup.position.clone(),
  )
  obcBinding.solidMaterials.push(
    obcMat,
    obcPortMat,
    obcGlazingMat,
    obcPalette.copperBusMat,
    obcPalette.aluFinMat,
    obcPalette.siliconPkgMat,
  )
  tagSubAssembly(obcMagneticsSub, {
    partId: 'obc_charger',
    partName: 'On-Board Charger (OBC)',
    category: 'energy_charging',
    subsystem: PE_SUBSYSTEM,
    subComponentName: 'PFC Chokes & Planar HF Transformer',
    explodeVector: new THREE.Vector3(0, 0.075, 0),
  })
  tagSubAssembly(obcCoverGroup, {
    partId: 'obc_charger',
    partName: 'On-Board Charger (OBC)',
    category: 'energy_charging',
    subsystem: PE_SUBSYSTEM,
    subComponentName: 'OBC Finned Inspection Lid',
    explodeVector: new THREE.Vector3(0, 0.16, 0),
  })
  registerPartGroup(
    obcBinding,
    obcGroup,
    new THREE.Vector3(-0.24, 0.3, -0.32),
    'rear_axle',
    0,
    0,
    PE_SUBSYSTEM,
    'On-Board AC Charger (OBC)',
  )
  appendSubLocalExplode(obcBinding, obcMagneticsSub, new THREE.Vector3(0, 0.075, 0))
  appendSubLocalExplode(obcBinding, obcCoverGroup, new THREE.Vector3(0, 0.16, 0))

  // =========================================================================
  // 3. HV-TO-12V DC-DC CONVERTER
  // =========================================================================
  const dcdcGroup = new THREE.Group()
  dcdcGroup.position.set(1.2, 0.54, 0.34)
  root.add(dcdcGroup)

  const dcdcPalette = makePerPartMetals()
  const dcdcMat = makePartMat(0x263140, 0.8, 0.32, 0x38bdf8, 1.3)
  const dcdcFinMat = makePartMat(0x64748b, 0.86, 0.28, 0x000000, 1.4)
  const bootRedMat = makePartMat(0xdc2626, 0.35, 0.48, 0xef4444)

  const dcdcGeom = new THREE.BoxGeometry(0.24, 0.085, 0.18)
  dcdcGroup.add(new THREE.Mesh(dcdcGeom, dcdcMat))
  addWireframeOverlay(dcdcGroup, dcdcGeom, 0x64748b, 0.6, 20)

  const dcdcFinGeom = new THREE.BoxGeometry(0.22, 0.012, 0.011)
  const dcdcFinTransforms: InstanceTransform[] = []
  for (let f = -3; f <= 3; f++) {
    dcdcFinTransforms.push({ position: [0, 0.048, f * 0.022] })
  }
  const dcdcFinsInst = createInstancedGeometryMesh(
    dcdcFinGeom,
    dcdcFinMat,
    dcdcFinTransforms,
  )
  dcdcFinsInst.userData.skipPick = true
  dcdcGroup.add(dcdcFinsInst)

  const stud12v = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.032, 12), dcdcPalette.copperBusMat)
  stud12v.position.set(0.075, 0.04, 0.075)
  dcdcGroup.add(stud12v)
  const cap12v = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.018, 12), bootRedMat)
  cap12v.position.set(0.075, 0.056, 0.075)
  dcdcGroup.add(cap12v)

  const dcdcBinding = createPartBinding(
    'dcdc_converter',
    'HV-to-12V DC-DC Converter',
    'power_electronics',
    true,
    dcdcGroup.position.clone(),
  )
  dcdcBinding.solidMaterials.push(dcdcMat, dcdcFinMat, dcdcPalette.copperBusMat, bootRedMat)
  registerPartGroup(
    dcdcBinding,
    dcdcGroup,
    new THREE.Vector3(0.08, 0.28, 0.34),
    'front_axle',
    0,
    0,
    PE_SUBSYSTEM,
    'HV-to-12V DC-DC Converter',
  )

  // =========================================================================
  // 4. HV POWER DISTRIBUTION UNIT (PDU / Contactor Junction Box)
  // =========================================================================
  const pduGroup = new THREE.Group()
  pduGroup.position.set(0.92, 0.535, 0.08)
  root.add(pduGroup)

  const pduPalette = makePerPartMetals()
  const pduMat = makePartMat(0x1e2530, 0.74, 0.36, 0x38bdf8, 1.3)
  const pduGlazingMat = makeGlazingPartMat(0x161f2b, 0.25)

  const pduBoxGeom = new THREE.BoxGeometry(0.18, 0.068, 0.24)
  pduGroup.add(new THREE.Mesh(pduBoxGeom, pduMat))
  addWireframeOverlay(pduGroup, pduBoxGeom, 0x94a3b8, 0.65, 20)

  const pduInternalsSub = new THREE.Group()
  const pduRelaysGeom = new THREE.CylinderGeometry(0.022, 0.022, 0.044, 14)
  for (const rz of [-0.065, 0.065]) {
    const relay = new THREE.Mesh(pduRelaysGeom, pduPalette.ceramicAlNMat)
    relay.position.set(-0.025, 0.036, rz)
    pduInternalsSub.add(relay)
  }
  const pduFuseGeom = new THREE.BoxGeometry(0.032, 0.022, 0.05)
  const fuseBlock = new THREE.Mesh(pduFuseGeom, pduPalette.hvOrangeMat)
  fuseBlock.position.set(0.035, 0.032, 0.0)
  pduInternalsSub.add(fuseBlock)
  pduGroup.add(pduInternalsSub)

  const pduCoverGroup = new THREE.Group()
  const pduLid = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.014, 0.232), pduGlazingMat)
  pduLid.position.set(0, 0.054, 0)
  pduCoverGroup.add(pduLid)
  const pduBoltPositions: Array<[number, number, number]> = [
    [-0.072, 0.063, -0.1],
    [-0.072, 0.063, 0.1],
    [0.072, 0.063, -0.1],
    [0.072, 0.063, 0.1],
    [0, 0.063, -0.1],
    [0, 0.063, 0.1],
  ]
  const pduBolts = createInstancedHexFasteners(pduBoltPositions, pduPalette.boltMat, 0.0065, 0.01)
  pduBolts.userData.skipPick = true
  pduCoverGroup.add(pduBolts)
  pduGroup.add(pduCoverGroup)

  const pduBinding = createPartBinding(
    'hv_pdu_junction',
    'HV PDU Contactor Box',
    'power_electronics',
    false,
    pduGroup.position.clone(),
  )
  pduBinding.solidMaterials.push(
    pduMat,
    pduPalette.hvOrangeMat,
    pduPalette.ceramicAlNMat,
    pduPalette.boltMat,
    pduGlazingMat,
  )
  tagSubAssembly(pduInternalsSub, {
    partId: 'hv_pdu_junction',
    partName: 'HV PDU Contactor Box',
    category: 'power_electronics',
    subsystem: PE_SUBSYSTEM,
    subComponentName: 'HV Relays & Pyro Fuse Block',
    explodeVector: new THREE.Vector3(0, 0.07, 0),
  })
  tagSubAssembly(pduCoverGroup, {
    partId: 'hv_pdu_junction',
    partName: 'HV PDU Contactor Box',
    category: 'power_electronics',
    subsystem: PE_SUBSYSTEM,
    subComponentName: 'PDU Bolted Service Lid',
    explodeVector: new THREE.Vector3(0, 0.16, 0),
  })
  registerPartGroup(
    pduBinding,
    pduGroup,
    new THREE.Vector3(0.0, 0.36, 0.0),
    'bulkhead',
    0,
    0,
    PE_SUBSYSTEM,
    'HV Power Distribution Unit (PDU)',
  )
  appendSubLocalExplode(pduBinding, pduInternalsSub, new THREE.Vector3(0, 0.07, 0))
  appendSubLocalExplode(pduBinding, pduCoverGroup, new THREE.Vector3(0, 0.16, 0))

  // =========================================================================
  // 5. CURVED ARMORED ORANGE HV CABLES & FLANGED INDUSTRIAL CONNECTORS
  // =========================================================================
  const busbarGroup = new THREE.Group()
  root.add(busbarGroup)

  const cablePalette = makePerPartMetals()
  const sharedConnGeoms = createSharedHvConnectorGeoms()
  const energyFlowMaterials: THREE.ShaderMaterial[] = []

  const cableRoutes: Array<{ subName: string; radius: number; points: THREE.Vector3[] }> = [
    {
      subName: 'HV+ Feeder Harness (PDU to SiC Inverter)',
      radius: 0.015,
      points: [
        new THREE.Vector3(1.01, 0.53, -0.02),
        new THREE.Vector3(1.05, 0.52, -0.12),
        new THREE.Vector3(1.07, 0.55, -0.12),
        new THREE.Vector3(1.09, 0.575, -0.095),
      ],
    },
    {
      subName: 'HV- Feeder Harness (PDU to SiC Inverter)',
      radius: 0.015,
      points: [
        new THREE.Vector3(1.01, 0.53, 0.16),
        new THREE.Vector3(1.05, 0.52, 0.14),
        new THREE.Vector3(1.07, 0.55, 0.11),
        new THREE.Vector3(1.09, 0.575, 0.095),
      ],
    },
    {
      subName: 'Pack BDU to PDU HV Trunk Cable',
      radius: 0.015,
      points: [
        new THREE.Vector3(0.955, 0.37, 0.16),
        new THREE.Vector3(0.99, 0.43, 0.16),
        new THREE.Vector3(0.96, 0.49, 0.13),
        new THREE.Vector3(0.92, 0.515, 0.11),
      ],
    },
    {
      subName: '3-Phase AC Shielded Harness (Inverter to PMSM)',
      radius: 0.014,
      points: [
        new THREE.Vector3(1.33, 0.55, -0.09),
        new THREE.Vector3(1.36, 0.47, -0.08),
        new THREE.Vector3(1.31, 0.42, -0.06),
        new THREE.Vector3(1.29, 0.38, -0.04),
      ],
    },
    {
      subName: '3-Phase AC Shielded Harness (Inverter to PMSM)',
      radius: 0.014,
      points: [
        new THREE.Vector3(1.33, 0.55, 0.09),
        new THREE.Vector3(1.36, 0.47, 0.08),
        new THREE.Vector3(1.31, 0.42, 0.06),
        new THREE.Vector3(1.29, 0.38, 0.04),
      ],
    },
    {
      subName: 'Auxiliary HV Cable (PDU to DC-DC Converter)',
      radius: 0.012,
      points: [
        new THREE.Vector3(0.99, 0.535, 0.19),
        new THREE.Vector3(1.06, 0.525, 0.25),
        new THREE.Vector3(1.1, 0.535, 0.28),
      ],
    },
    {
      subName: 'Rear OBC Charge Feeder HV Cable',
      radius: 0.014,
      points: [
        new THREE.Vector3(-0.98, 0.3, -0.2),
        new THREE.Vector3(-1.05, 0.41, -0.26),
        new THREE.Vector3(-1.12, 0.53, -0.31),
        new THREE.Vector3(-1.14, 0.59, -0.32),
      ],
    },
  ]

  for (const route of cableRoutes) {
    const cableSub = new THREE.Group()
    const curve = new THREE.CatmullRomCurve3(route.points)
    const outerGeom = new THREE.TubeGeometry(curve, 32, route.radius, 10, false)
    cableSub.add(new THREE.Mesh(outerGeom, cablePalette.hvOrangeMat))

    for (const u of [0.35, 0.68]) {
      const pt = curve.getPoint(u)
      const tang = curve.getTangent(u)
      const cuff = new THREE.Mesh(
        new THREE.CylinderGeometry(route.radius * 1.24, route.radius * 1.24, 0.022, 10),
        cablePalette.connectorBootMat,
      )
      cuff.position.copy(pt)
      cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tang.normalize())
      cuff.userData.skipPick = true
      cableSub.add(cuff)
    }

    addFlangedHvConnector(
      cableSub,
      curve.getPoint(0.0),
      curve.getTangent(0.0),
      cablePalette.hvOrangeMat,
      cablePalette.aluFinMat,
      cablePalette.connectorBootMat,
      sharedConnGeoms,
    )
    addFlangedHvConnector(
      cableSub,
      curve.getPoint(1.0),
      curve.getTangent(1.0).negate(),
      cablePalette.hvOrangeMat,
      cablePalette.aluFinMat,
      cablePalette.connectorBootMat,
      sharedConnGeoms,
    )

    const flowGeom = new THREE.TubeGeometry(curve, 36, route.radius * 1.38, 10, false)
    const flowMat = createEnergyFlowMaterial()
    const flowMesh = new THREE.Mesh(flowGeom, flowMat)
    flowMesh.userData.skipPick = true
    cableSub.add(flowMesh)
    energyFlowMaterials.push(flowMat)

    tagSubAssembly(cableSub, {
      partId: 'hv_busbar_harness',
      partName: 'HV Orange Busbar Harness',
      category: 'powertrain_drive',
      subsystem: PE_SUBSYSTEM,
      subComponentName: route.subName,
      explodeVector: new THREE.Vector3(0.0, 0.14, 0.0),
    })
    busbarGroup.add(cableSub)
  }

  const busbarBinding = createPartBinding(
    'hv_busbar_harness',
    'HV Orange Busbar Harness',
    'powertrain_drive',
    true,
    new THREE.Vector3(1.05, 0.48, 0.0),
  )
  busbarBinding.solidMaterials.push(
    cablePalette.hvOrangeMat,
    cablePalette.copperBusMat,
    cablePalette.aluFinMat,
    cablePalette.connectorBootMat,
  )
  registerPartGroup(
    busbarBinding,
    busbarGroup,
    new THREE.Vector3(0.0, 0.14, 0.0),
    'bulkhead',
    0,
    0,
    PE_SUBSYSTEM,
    'Armored Orange HV Cables & Flanged Connectors',
  )

  return {
    invBinding,
    obcBinding,
    dcdcBinding,
    pduBinding,
    busbarBinding,
    inverterBodyMat,
    energyFlowMaterials,
  }
}
