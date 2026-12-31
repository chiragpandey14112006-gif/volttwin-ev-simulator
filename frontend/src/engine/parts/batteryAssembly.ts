import * as THREE from 'three'
import { createCoolantFlowMaterial, createThermalModuleMaterial } from '../thermalShader'
import {
  addWireframeOverlay,
  appendSubLocalExplode,
  createInstancedGeometryMesh,
  createInstancedHexFasteners,
  createPartBinding,
  registerPartGroup,
  tagMeshPart,
  tagSubAssembly,
  type InstanceTransform,
} from '../vehicle/geometryUtils'
import { makeGlazingPartMat, makePartMat } from '../vehicle/materials'
import { NUM_BATTERY_MODULES, type PartVisualBinding } from '../vehicle/types'

export interface BatteryAssemblyBuildResult {
  batteryBinding: PartVisualBinding
  bmsBinding: PartVisualBinding
  coldPlateBinding: PartVisualBinding
  moduleMeshes: THREE.Mesh[]
  moduleMaterials: THREE.ShaderMaterial[]
  moduleHighlightEdges: THREE.LineSegments[]
  batteryRailMat: THREE.MeshStandardMaterial
  bmsLedMat: THREE.MeshStandardMaterial
  coldPlateMat: THREE.MeshStandardMaterial
  coldChannelMat: THREE.MeshStandardMaterial
  coldPlateFlowMaterials: THREE.ShaderMaterial[]
}

const BATTERY_SUBSYSTEM = 'Battery & HV Pack'
const THERMAL_SUBSYSTEM = 'Thermal Management'

export function buildBatteryAssembly(root: THREE.Group): BatteryAssemblyBuildResult {
  // =========================================================================
  // 1. HV SKATEBOARD BATTERY PACK (Crash Frame, Bolted Cover, Modules, Busbars, MSD)
  // =========================================================================
  const batteryGroup = new THREE.Group()
  root.add(batteryGroup)

  const batteryRailMat = makePartMat(0x262e3a, 0.8, 0.34, 0x000000, 1.35)
  const trayFloorMat = makePartMat(0x161b23, 0.68, 0.44, 0x000000, 1.2)
  const fastenerMat = makePartMat(0x9aa6b8, 0.94, 0.22, 0x000000, 1.55)
  const copperMat = makePartMat(0xc9641a, 0.94, 0.18, 0xf59e0b, 1.55)
  const hvOrangeMat = makePartMat(0xea580c, 0.42, 0.42, 0xf59e0b, 1.1)
  const ceramicWhiteMat = makePartMat(0xdbe3ee, 0.18, 0.32, 0x000000, 1.15)
  const coverFrameMat = makePartMat(0x1e2531, 0.72, 0.36, 0x000000, 1.25)
  const coverGlazingMat = makeGlazingPartMat(0x111924, 0.22)

  const batteryBinding = createPartBinding(
    'battery_pack',
    'HV Skateboard Battery Pack',
    'energy_charging',
    true,
    new THREE.Vector3(0.0, 0.34, 0.0),
  )
  batteryBinding.solidMaterials.push(
    batteryRailMat,
    trayFloorMat,
    fastenerMat,
    copperMat,
    hvOrangeMat,
    ceramicWhiteMat,
    coverFrameMat,
    coverGlazingMat,
  )

  // 1A. Extruded aluminum crash-frame tray with stepped hollow side channels & mounting flanges
  const trayGroup = new THREE.Group()
  batteryGroup.add(trayGroup)

  const trayFloorGeom = new THREE.BoxGeometry(2.04, 0.024, 1.24)
  const trayFloor = new THREE.Mesh(trayFloorGeom, trayFloorMat)
  trayFloor.position.set(0, 0.2, 0)
  trayGroup.add(trayFloor)
  addWireframeOverlay(trayFloor, trayFloorGeom, 0x3b4758, 0.65, 20)

  // Stepped extruded crash-rail cross-section in (Z, Y) extruded along X
  const railProfile = new THREE.Shape()
  railProfile.moveTo(-0.028, 0.0)
  railProfile.lineTo(0.032, 0.0)
  railProfile.lineTo(0.032, 0.024)
  railProfile.lineTo(0.058, 0.024)
  railProfile.lineTo(0.058, 0.044)
  railProfile.lineTo(0.028, 0.044)
  railProfile.lineTo(0.028, 0.142)
  railProfile.lineTo(-0.028, 0.142)
  railProfile.closePath()

  const crashRailGeom = new THREE.ExtrudeGeometry(railProfile, {
    depth: 2.08,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
  })
  crashRailGeom.rotateY(Math.PI / 2)
  crashRailGeom.translate(-1.04, 0.194, 0)

  for (const side of [-1, 1] as const) {
    const rail = new THREE.Mesh(crashRailGeom, batteryRailMat)
    rail.position.z = side * 0.645
    if (side < 0) rail.scale.z = -1
    trayGroup.add(rail)
    addWireframeOverlay(rail, crashRailGeom, 0x475569, 0.56, 20)
  }

  // Front and rear extruded crash bulkhead crossmembers
  const endBeamGeom = new THREE.BoxGeometry(0.064, 0.146, 1.35)
  for (const xPos of [-1.01, 1.01]) {
    const beam = new THREE.Mesh(endBeamGeom, batteryRailMat)
    beam.position.set(xPos, 0.266, 0)
    trayGroup.add(beam)
    addWireframeOverlay(beam, endBeamGeom, 0x475569, 0.58, 20)
  }

  // Center structural spine & cross-module divider baffles
  const spineGeom = new THREE.BoxGeometry(1.96, 0.128, 0.048)
  const spineMesh = new THREE.Mesh(spineGeom, batteryRailMat)
  spineMesh.position.set(0, 0.266, 0)
  trayGroup.add(spineMesh)

  const baffleGeom = new THREE.BoxGeometry(0.014, 0.102, 1.18)
  const baffleTransforms: InstanceTransform[] = [-0.46, 0.0, 0.46].map((bx) => ({
    position: [bx, 0.262, 0],
  }))
  const bafflesInst = createInstancedGeometryMesh(baffleGeom, trayFloorMat, baffleTransforms)
  bafflesInst.userData.skipPick = true
  trayGroup.add(bafflesInst)

  // Outboard CNC mounting flange tabs + instanced M10 shear washers/bolts
  const mountEarGeom = new THREE.BoxGeometry(0.075, 0.014, 0.068)
  const flangeBoltPositions: Array<[number, number, number]> = []
  for (const xEar of [-0.82, -0.28, 0.28, 0.82]) {
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Mesh(mountEarGeom, batteryRailMat)
      ear.position.set(xEar, 0.214, side * 0.708)
      trayGroup.add(ear)
      addWireframeOverlay(ear, mountEarGeom, 0x64748b, 0.45, 20)
      flangeBoltPositions.push([xEar, 0.228, side * 0.715])
    }
  }
  const flangeBolts = createInstancedHexFasteners(flangeBoltPositions, fastenerMat, 0.012, 0.015)
  flangeBolts.userData.skipPick = true
  trayGroup.add(flangeBolts)

  tagSubAssembly(trayGroup, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subComponentName: 'Extruded Al Crash-Frame & Mounting Flanges',
    explodeVector: new THREE.Vector3(0, -0.18, 0),
  })

  // 1B. Internal 16 Prismatic/Cylindrical Cell Module Arrays + Instanced Terminal Caps
  const modulesSubGroup = new THREE.Group()
  batteryGroup.add(modulesSubGroup)

  const moduleMeshes: THREE.Mesh[] = []
  const moduleMaterials: THREE.ShaderMaterial[] = []
  const moduleHighlightEdges: THREE.LineSegments[] = []

  const moduleGeom = new THREE.BoxGeometry(0.205, 0.105, 0.52)
  const startX = -0.805
  const pitchX = 0.23
  const rowZ = [-0.31, 0.31]
  const cellCapPositions: Array<[number, number, number]> = []
  const cellCoreTransforms: InstanceTransform[] = []

  for (let idx = 0; idx < NUM_BATTERY_MODULES; idx++) {
    const row = Math.floor(idx / 8)
    const col = idx % 8
    const modX = startX + col * pitchX
    const modZ = rowZ[row]
    const modMat = createThermalModuleMaterial(25.0)
    const modMesh = new THREE.Mesh(moduleGeom, modMat)
    modMesh.position.set(modX, 0.27, modZ)
    modMesh.userData = {
      partId: 'battery_pack',
      partName: 'HV Skateboard Battery Pack',
      category: 'energy_charging',
      subsystem: BATTERY_SUBSYSTEM,
      subComponentName: 'Prismatic / Cylindrical Cell Module Array',
      explodeVector: new THREE.Vector3(0, 0.08, 0),
      moduleId: idx,
    }
    modulesSubGroup.add(modMesh)

    const highlight = addWireframeOverlay(modMesh, moduleGeom, 0xe6edf3, 0.32, 20)
    moduleMeshes.push(modMesh)
    moduleMaterials.push(modMat)
    moduleHighlightEdges.push(highlight)

    // Collect 2x3 cell pillar & terminal coordinates per module (96 total instanced cells)
    for (const cxOff of [-0.055, 0.0, 0.055]) {
      for (const czOff of [-0.15, 0.15]) {
        cellCapPositions.push([modX + cxOff, 0.326, modZ + czOff])
        cellCoreTransforms.push({ position: [modX + cxOff, 0.274, modZ + czOff] })
      }
    }
  }

  const cellCoreGeom = new THREE.CylinderGeometry(0.022, 0.022, 0.098, 12)
  const cellCansInst = createInstancedGeometryMesh(cellCoreGeom, trayFloorMat, cellCoreTransforms)
  cellCansInst.userData.skipPick = true
  tagSubAssembly(cellCansInst, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subComponentName: 'Prismatic / Cylindrical Cell Module Array',
    explodeVector: new THREE.Vector3(0, 0.08, 0),
  })
  modulesSubGroup.add(cellCansInst)

  const cellCapsInst = createInstancedHexFasteners(cellCapPositions, fastenerMat, 0.012, 0.008)
  cellCapsInst.userData.skipPick = true
  tagSubAssembly(cellCapsInst, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subComponentName: 'Prismatic / Cylindrical Cell Module Array',
    explodeVector: new THREE.Vector3(0, 0.08, 0),
  })
  modulesSubGroup.add(cellCapsInst)

  // 1C. Internal Copper Busbar Interconnects (Series links + rear crossover + orange clips)
  const busbarArrayGroup = new THREE.Group()
  batteryGroup.add(busbarArrayGroup)

  const linkGeom = new THREE.BoxGeometry(0.11, 0.008, 0.032)
  const clipGeom = new THREE.BoxGeometry(0.034, 0.014, 0.04)
  const strapTransforms: InstanceTransform[] = []
  const clipTransforms: InstanceTransform[] = []
  for (const rowSign of [-1, 1] as const) {
    const busZ = rowSign * 0.21
    for (let c = 0; c < 7; c++) {
      const linkX = startX + c * pitchX + pitchX * 0.5
      strapTransforms.push({ position: [linkX, 0.332, busZ] })
      clipTransforms.push({ position: [linkX, 0.332, busZ] })
    }
  }
  const strapsInst = createInstancedGeometryMesh(linkGeom, copperMat, strapTransforms)
  busbarArrayGroup.add(strapsInst)
  const clipsInst = createInstancedGeometryMesh(clipGeom, hvOrangeMat, clipTransforms)
  clipsInst.userData.skipPick = true
  busbarArrayGroup.add(clipsInst)

  // Rear U-turn cross-bank copper busbar jumper + front BDU collector bars
  const rearTurnCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(startX - 0.02, 0.332, -0.24),
    new THREE.Vector3(-0.92, 0.338, -0.16),
    new THREE.Vector3(-0.92, 0.338, 0.16),
    new THREE.Vector3(startX - 0.02, 0.332, 0.24),
  ])
  busbarArrayGroup.add(new THREE.Mesh(new THREE.TubeGeometry(rearTurnCurve, 20, 0.011, 8, false), copperMat))

  for (const signZ of [-1, 1] as const) {
    const frontLeadCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.82, 0.332, signZ * 0.22),
      new THREE.Vector3(0.88, 0.34, signZ * 0.2),
      new THREE.Vector3(0.94, 0.345, signZ * 0.18),
    ])
    busbarArrayGroup.add(
      new THREE.Mesh(new THREE.TubeGeometry(frontLeadCurve, 14, 0.011, 8, false), copperMat),
    )
  }

  // 1D. HV Contactors, Pyro-Fuse & Manual Service Disconnect (MSD) Plug
  const bduGroup = new THREE.Group()
  batteryGroup.add(bduGroup)

  const contactorGeom = new THREE.CylinderGeometry(0.028, 0.028, 0.056, 16)
  const contactorCapGeom = new THREE.CylinderGeometry(0.018, 0.022, 0.014, 14)
  for (const zContactor of [-0.19, 0.19]) {
    const body = new THREE.Mesh(contactorGeom, ceramicWhiteMat)
    body.position.set(0.955, 0.352, zContactor)
    tagMeshPart(body, 'battery_pack', 'HV Skateboard Battery Pack', 'energy_charging', undefined, BATTERY_SUBSYSTEM, 'HV+ / HV- Ceramic Contactors', new THREE.Vector3(0.14, 0.26, 0))
    bduGroup.add(body)
    addWireframeOverlay(body, contactorGeom, 0x64748b, 0.45, 20)

    const cap = new THREE.Mesh(contactorCapGeom, copperMat)
    cap.position.set(0.955, 0.384, zContactor)
    tagMeshPart(cap, 'battery_pack', 'HV Skateboard Battery Pack', 'energy_charging', undefined, BATTERY_SUBSYSTEM, 'HV+ / HV- Ceramic Contactors', new THREE.Vector3(0.14, 0.26, 0))
    bduGroup.add(cap)
  }

  // Pyro-fuse disconnect cartridge + manganin current shunt
  const pyroBodyGeom = new THREE.BoxGeometry(0.052, 0.036, 0.088)
  const pyroBody = new THREE.Mesh(pyroBodyGeom, trayFloorMat)
  pyroBody.position.set(0.955, 0.346, -0.085)
  tagMeshPart(pyroBody, 'battery_pack', 'HV Skateboard Battery Pack', 'energy_charging', undefined, BATTERY_SUBSYSTEM, 'Pyro-Fuse & Current Shunt', new THREE.Vector3(0.14, 0.26, 0))
  bduGroup.add(pyroBody)
  const pyroBand = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.014, 0.036), hvOrangeMat)
  pyroBand.position.set(0.955, 0.366, -0.085)
  tagMeshPart(pyroBand, 'battery_pack', 'HV Skateboard Battery Pack', 'energy_charging', undefined, BATTERY_SUBSYSTEM, 'Pyro-Fuse & Current Shunt', new THREE.Vector3(0.14, 0.26, 0))
  bduGroup.add(pyroBand)

  // Manual Service Disconnect (MSD) safety plug with flip handle
  const msdBase = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.034, 0.078), trayFloorMat)
  msdBase.position.set(0.96, 0.346, 0.09)
  tagMeshPart(msdBase, 'battery_pack', 'HV Skateboard Battery Pack', 'energy_charging', undefined, BATTERY_SUBSYSTEM, 'Manual Service Disconnect (MSD) Plug', new THREE.Vector3(0.14, 0.26, 0))
  bduGroup.add(msdBase)
  const msdGripGeom = new THREE.BoxGeometry(0.054, 0.032, 0.062)
  const msdGrip = new THREE.Mesh(msdGripGeom, hvOrangeMat)
  msdGrip.position.set(0.965, 0.372, 0.09)
  tagMeshPart(msdGrip, 'battery_pack', 'HV Skateboard Battery Pack', 'energy_charging', undefined, BATTERY_SUBSYSTEM, 'Manual Service Disconnect (MSD) Plug', new THREE.Vector3(0.14, 0.26, 0))
  bduGroup.add(msdGrip)
  addWireframeOverlay(msdGrip, msdGripGeom, 0xf59e0b, 0.65, 20)

  // 1E. Removable Top Cover Plate + 34 Instanced Perimeter Hex Flange Bolts
  const topCoverGroup = new THREE.Group()
  batteryGroup.add(topCoverGroup)

  const rimLongGeom = new THREE.BoxGeometry(2.04, 0.016, 0.072)
  for (const rz of [-0.605, 0.605]) {
    const rim = new THREE.Mesh(rimLongGeom, coverFrameMat)
    rim.position.set(0, 0.346, rz)
    topCoverGroup.add(rim)
    addWireframeOverlay(rim, rimLongGeom, 0x64748b, 0.55, 20)
  }
  const rimShortGeom = new THREE.BoxGeometry(0.075, 0.016, 1.14)
  for (const rx of [-0.985, 0.985]) {
    const rim = new THREE.Mesh(rimShortGeom, coverFrameMat)
    rim.position.set(rx, 0.346, 0)
    topCoverGroup.add(rim)
    addWireframeOverlay(rim, rimShortGeom, 0x64748b, 0.55, 20)
  }

  // Smoked translucent inspection pane + stamped longitudinal cover stiffener ribs
  const coverPaneGeom = new THREE.BoxGeometry(1.9, 0.01, 1.14)
  const coverPane = new THREE.Mesh(coverPaneGeom, coverGlazingMat)
  coverPane.position.set(0, 0.348, 0)
  topCoverGroup.add(coverPane)

  const coverRibGeom = new THREE.BoxGeometry(1.86, 0.01, 0.022)
  const coverRibTransforms: InstanceTransform[] = [-0.31, 0.0, 0.31].map((ribZ) => ({
    position: [0, 0.354, ribZ],
  }))
  const coverRibsInst = createInstancedGeometryMesh(coverRibGeom, coverFrameMat, coverRibTransforms)
  coverRibsInst.userData.skipPick = true
  topCoverGroup.add(coverRibsInst)

  const coverBoltPositions: Array<[number, number, number]> = []
  for (let i = 0; i < 11; i++) {
    const bx = -0.92 + i * 0.184
    coverBoltPositions.push([bx, 0.358, -0.605], [bx, 0.358, 0.605])
  }
  for (const bz of [-0.42, -0.21, 0.0, 0.21, 0.42]) {
    coverBoltPositions.push([-0.985, 0.358, bz], [0.985, 0.358, bz])
  }
  for (const bx of [-0.6, -0.2, 0.2, 0.6]) {
    coverBoltPositions.push([bx, 0.362, 0.0])
  }
  const coverBolts = createInstancedHexFasteners(coverBoltPositions, fastenerMat, 0.01, 0.012)
  coverBolts.userData.skipPick = true
  topCoverGroup.add(coverBolts)

  // Pre-tag child sub-assemblies BEFORE registerPartGroup so parent registration keeps exact subComponentName & explodeVector
  tagSubAssembly(modulesSubGroup, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subComponentName: 'Prismatic / Cylindrical Cell Module Array',
    explodeVector: new THREE.Vector3(0, 0.08, 0),
  })
  tagSubAssembly(busbarArrayGroup, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subComponentName: 'Copper Busbar Interconnects',
    explodeVector: new THREE.Vector3(0, 0.19, 0),
  })
  tagSubAssembly(bduGroup, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subComponentName: 'HV Contactors, Pyro-Fuse & MSD Plug',
    explodeVector: new THREE.Vector3(0.14, 0.27, 0),
  })
  tagSubAssembly(topCoverGroup, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subComponentName: 'Removable Bolted Top Cover Plate',
    explodeVector: new THREE.Vector3(0, 0.46, 0),
  })

  // Register parent container first (movableEntries[0]), then local exploding sub-assemblies
  registerPartGroup(
    batteryBinding,
    batteryGroup,
    new THREE.Vector3(0, -0.18, 0),
    'floor_pack',
    0,
    0,
    BATTERY_SUBSYSTEM,
    'Extruded Al Crash-Frame Tray',
  )
  appendSubLocalExplode(batteryBinding, modulesSubGroup, new THREE.Vector3(0, 0.08, 0))
  appendSubLocalExplode(batteryBinding, busbarArrayGroup, new THREE.Vector3(0, 0.19, 0))
  appendSubLocalExplode(batteryBinding, bduGroup, new THREE.Vector3(0.14, 0.27, 0))
  appendSubLocalExplode(batteryBinding, topCoverGroup, new THREE.Vector3(0, 0.46, 0))

  // =========================================================================
  // 2. BMS MASTER & DISTRIBUTED SLAVE CSC PCBS
  // =========================================================================
  const bmsGroup = new THREE.Group()
  bmsGroup.position.set(0.94, 0.405, 0.0)
  root.add(bmsGroup)

  const bmsMat = makePartMat(0x232d3b, 0.72, 0.34, 0x38bdf8)
  const bmsPcbMat = makePartMat(0x0f5132, 0.25, 0.45, 0x10b981, 0.9)
  const bmsChipMat = makePartMat(0x11141a, 0.35, 0.55)
  const bmsLedMat = makePartMat(0x38bdf8, 0.25, 0.25, 0x38bdf8)
  bmsLedMat.emissiveIntensity = 0.65
  const bmsHdrMat = makePartMat(0x171c24, 0.6, 0.4)
  const bmsShieldMat = makeGlazingPartMat(0x1c2735, 0.28)

  const bmsBoxGeom = new THREE.BoxGeometry(0.18, 0.048, 0.38)
  bmsGroup.add(new THREE.Mesh(bmsBoxGeom, bmsMat))
  addWireframeOverlay(bmsGroup, bmsBoxGeom, 0x38bdf8, 0.55, 20)

  const bmsPcbSubGroup = new THREE.Group()
  const masterPcb = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.01, 0.34), bmsPcbMat)
  masterPcb.position.set(0, 0.026, 0)
  bmsPcbSubGroup.add(masterPcb)

  const safetyMcu = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.01, 0.044), bmsChipMat)
  safetyMcu.position.set(0.01, 0.034, 0)
  bmsPcbSubGroup.add(safetyMcu)
  for (const zIso of [-0.09, -0.045, 0.045, 0.09]) {
    const xfmr = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, 0.024), bmsChipMat)
    xfmr.position.set(-0.035, 0.035, zIso)
    bmsPcbSubGroup.add(xfmr)
  }
  bmsGroup.add(bmsPcbSubGroup)

  const ledMesh = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.014, 0.26), bmsLedMat)
  ledMesh.position.set(0.09, 0.01, 0)
  bmsGroup.add(ledMesh)

  const hdrGeom = new THREE.BoxGeometry(0.042, 0.03, 0.068)
  for (const zOff of [-0.12, 0.12]) {
    const hdr = new THREE.Mesh(hdrGeom, bmsHdrMat)
    hdr.position.set(-0.082, 0.012, zOff)
    bmsGroup.add(hdr)
  }

  const bmsLidSubGroup = new THREE.Group()
  const bmsLidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.178, 0.01, 0.376), bmsShieldMat)
  bmsLidMesh.position.set(0, 0.045, 0)
  bmsLidSubGroup.add(bmsLidMesh)
  bmsGroup.add(bmsLidSubGroup)

  // Distributed Slave CSC boards seated cleanly atop cell module banks with isoSPI harness
  const slaveBmsGroup = new THREE.Group()
  root.add(slaveBmsGroup)
  const slavePcbGeom = new THREE.BoxGeometry(0.24, 0.008, 0.12)
  const slaveIcsGeom = new THREE.BoxGeometry(0.032, 0.01, 0.032)
  for (const sx of [-0.57, 0.12]) {
    for (const sz of [-0.31, 0.31]) {
      const board = new THREE.Mesh(slavePcbGeom, bmsPcbMat)
      board.position.set(sx, 0.34, sz)
      slaveBmsGroup.add(board)
      addWireframeOverlay(board, slavePcbGeom, 0x38bdf8, 0.42, 20)

      const afe = new THREE.Mesh(slaveIcsGeom, bmsChipMat)
      afe.position.set(sx, 0.348, sz)
      slaveBmsGroup.add(afe)
    }
  }
  const isoSpiMat = makePartMat(0x0ea5e9, 0.4, 0.4, 0x38bdf8)
  for (const sz of [-0.31, 0.31]) {
    const isoCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.46, 0.342, sz),
      new THREE.Vector3(-0.18, 0.345, sz * 0.85),
      new THREE.Vector3(0.24, 0.345, sz * 0.85),
      new THREE.Vector3(0.84, 0.39, sz * 0.42),
    ])
    slaveBmsGroup.add(new THREE.Mesh(new THREE.TubeGeometry(isoCurve, 22, 0.0055, 6, false), isoSpiMat))
  }

  const bmsBinding = createPartBinding(
    'bms_controller',
    'Battery Management System (BMS)',
    'energy_charging',
    true,
    bmsGroup.position.clone(),
  )
  bmsBinding.solidMaterials.push(bmsMat, bmsHdrMat, bmsPcbMat, bmsChipMat, bmsShieldMat, isoSpiMat)

  tagSubAssembly(bmsPcbSubGroup, {
    partId: 'bms_controller',
    partName: 'Battery Management System (BMS)',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subComponentName: 'BMS Master Controller PCB',
    explodeVector: new THREE.Vector3(0, 0.07, 0),
  })
  tagSubAssembly(bmsLidSubGroup, {
    partId: 'bms_controller',
    partName: 'Battery Management System (BMS)',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subComponentName: 'BMS Shield Cover',
    explodeVector: new THREE.Vector3(0, 0.14, 0),
  })

  registerPartGroup(
    bmsBinding,
    bmsGroup,
    new THREE.Vector3(-0.06, 0.28, 0.0),
    'bulkhead',
    0,
    0,
    BATTERY_SUBSYSTEM,
    'BMS Master Controller PCB',
  )
  appendSubLocalExplode(bmsBinding, bmsPcbSubGroup, new THREE.Vector3(0, 0.07, 0))
  appendSubLocalExplode(bmsBinding, bmsLidSubGroup, new THREE.Vector3(0, 0.14, 0))
  registerPartGroup(
    bmsBinding,
    slaveBmsGroup,
    new THREE.Vector3(0, 0.24, 0),
    'floor_pack',
    0,
    0,
    BATTERY_SUBSYSTEM,
    'BMS Distributed Slave CSC PCBs',
  )

  // =========================================================================
  // 3. SERPENTINE LIQUID-COOLING COLD PLATE (Underneath Pack Floor)
  // =========================================================================
  const coldPlateGroup = new THREE.Group()
  coldPlateGroup.position.set(0, 0.168, 0)
  root.add(coldPlateGroup)

  const coldPlateMat = makePartMat(0x526174, 0.9, 0.23, 0x38bdf8, 1.45)
  const coldChannelMat = makePartMat(0x0ea5e9, 0.7, 0.28, 0x38bdf8, 1.35)
  const timPadMat = makePartMat(0x1e4d6b, 0.2, 0.65, 0x38bdf8, 0.9)

  const plateGeom = new THREE.BoxGeometry(1.98, 0.012, 1.18)
  coldPlateGroup.add(new THREE.Mesh(plateGeom, coldPlateMat))
  addWireframeOverlay(coldPlateGroup, plateGeom, 0x38bdf8, 0.58, 20)

  const timSubGroup = new THREE.Group()
  const timGeom = new THREE.BoxGeometry(1.92, 0.004, 1.12)
  const timMesh = new THREE.Mesh(timGeom, timPadMat)
  timMesh.position.set(0, 0.008, 0)
  timSubGroup.add(timMesh)
  coldPlateGroup.add(timSubGroup)

  const serpTubeSubGroup = new THREE.Group()
  // Continuous serpentine cooling tube weaving across 8 passes underneath the modules
  const serpPts: THREE.Vector3[] = [new THREE.Vector3(1.01, -0.006, -0.46)]
  const passZ = [-0.46, -0.32, -0.18, -0.06, 0.06, 0.18, 0.32, 0.46]
  for (let i = 0; i < passZ.length; i++) {
    const zCur = passZ[i]
    const xA = i % 2 === 0 ? 0.88 : -0.88
    const xB = i % 2 === 0 ? -0.88 : 0.88
    serpPts.push(new THREE.Vector3(xA, -0.007, zCur))
    serpPts.push(new THREE.Vector3(xB, -0.007, zCur))
  }
  serpPts.push(new THREE.Vector3(1.01, -0.006, 0.46))

  const serpCurve = new THREE.CatmullRomCurve3(serpPts, false, 'catmullrom', 0.18)
  const serpGeom = new THREE.TubeGeometry(serpCurve, 96, 0.011, 8, false)
  serpTubeSubGroup.add(new THREE.Mesh(serpGeom, coldChannelMat))

  const coldPlateFlowMat = createCoolantFlowMaterial('cold')
  const coldPlateFlowMesh = new THREE.Mesh(
    new THREE.TubeGeometry(serpCurve, 96, 0.015, 8, false),
    coldPlateFlowMat,
  )
  coldPlateFlowMesh.userData.skipPick = true
  serpTubeSubGroup.add(coldPlateFlowMesh)

  const manifoldPortGeom = new THREE.CylinderGeometry(0.017, 0.017, 0.068, 12)
  manifoldPortGeom.rotateZ(Math.PI / 2)
  for (const zOff of [-0.46, 0.46]) {
    const port = new THREE.Mesh(manifoldPortGeom, coldChannelMat)
    port.position.set(1.01, -0.004, zOff)
    serpTubeSubGroup.add(port)
  }
  coldPlateGroup.add(serpTubeSubGroup)

  const coldPlateBinding = createPartBinding(
    'battery_thermal_plate',
    'Serpentine Liquid Cold Plate & TIM',
    'thermal_cabin',
    false,
    coldPlateGroup.position.clone(),
  )
  coldPlateBinding.solidMaterials.push(coldPlateMat, coldChannelMat, timPadMat)
  tagSubAssembly(timSubGroup, {
    partId: 'battery_thermal_plate',
    partName: 'Serpentine Liquid Cold Plate & TIM',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'Silicone Thermal Interface Pad (TIM)',
    explodeVector: new THREE.Vector3(0, 0.12, 0),
  })
  tagSubAssembly(serpTubeSubGroup, {
    partId: 'battery_thermal_plate',
    partName: 'Serpentine Liquid Cold Plate & TIM',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subComponentName: 'Serpentine Dual-Channel Coolant Tube',
    explodeVector: new THREE.Vector3(0, -0.09, 0),
  })
  registerPartGroup(
    coldPlateBinding,
    coldPlateGroup,
    new THREE.Vector3(0, -0.34, 0),
    'floor_pack',
    0,
    0,
    THERMAL_SUBSYSTEM,
    'Serpentine Liquid Cold Plate & TIM',
  )
  appendSubLocalExplode(coldPlateBinding, timSubGroup, new THREE.Vector3(0, 0.12, 0))
  appendSubLocalExplode(coldPlateBinding, serpTubeSubGroup, new THREE.Vector3(0, -0.09, 0))

  return {
    batteryBinding,
    bmsBinding,
    coldPlateBinding,
    moduleMeshes,
    moduleMaterials,
    moduleHighlightEdges,
    batteryRailMat,
    bmsLedMat,
    coldPlateMat,
    coldChannelMat,
    coldPlateFlowMaterials: [coldPlateFlowMat],
  }
}
