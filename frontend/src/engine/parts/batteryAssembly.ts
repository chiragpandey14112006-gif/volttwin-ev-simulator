import * as THREE from 'three'
import { createCoolantFlowMaterial, createThermalModuleMaterial } from '../thermalShader'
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
    if (meta.moduleId !== undefined) {
      target.userData.moduleId = meta.moduleId
    }
  }
  assign(rootObj)
  rootObj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      assign(child)
    }
  })
}

export function buildBatteryAssembly(root: THREE.Group): BatteryAssemblyBuildResult {
  // =========================================================================
  // 1. HV SKATEBOARD BATTERY PACK (Crash Tray, Cell Modules, Busbars, BDU, Cover)
  // =========================================================================
  const batteryGroup = new THREE.Group()
  root.add(batteryGroup)

  const batteryRailMat = makePartMat(0x525d6d, 0.88, 0.28, 0x000000, 1.4)
  const trayFloorMat = makePartMat(0x1b222c, 0.72, 0.42, 0x000000, 1.2)
  const fastenerMat = makePartMat(0xa6b2c4, 0.94, 0.2, 0x000000, 1.55)
  const copperMat = makePartMat(0xc9641a, 0.94, 0.18, 0xf59e0b, 1.55)
  const hvOrangeMat = makePartMat(0xea580c, 0.38, 0.42, 0xf59e0b, 1.1)
  const ceramicWhiteMat = makePartMat(0xdbe3ee, 0.18, 0.32, 0x000000, 1.15)
  const coverFrameMat = makePartMat(0x232b38, 0.78, 0.34, 0x000000, 1.28)
  const coverGlazingMat = makeGlazingPartMat(0x111924, 0.22)
  const epdmSealMat = makePartMat(0x111419, 0.08, 0.85, 0x000000, 0.9)
  const moduleFrameMat = makePartMat(0x2a3342, 0.65, 0.44, 0x000000, 1.15)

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
    epdmSealMat,
    moduleFrameMat,
  )

  // 1A. Extruded aluminum structural tray with side impact crash beams & perimeter bolt flanges
  const trayGroup = new THREE.Group()
  batteryGroup.add(trayGroup)

  const trayFloorGeom = new THREE.BoxGeometry(2.04, 0.024, 1.24)
  const trayFloor = new THREE.Mesh(trayFloorGeom, trayFloorMat)
  trayFloor.position.set(0, 0.2, 0)
  trayGroup.add(trayFloor)
  addWireframeOverlay(trayFloor, trayFloorGeom, 0x3b4758, 0.65, 20)

  // Longitudinal floor stiffening channels
  const floorRibGeom = new THREE.BoxGeometry(1.94, 0.012, 0.036)
  const floorRibs = createInstancedGeometryMesh(
    floorRibGeom,
    batteryRailMat,
    [-0.44, -0.22, 0.22, 0.44].map((rz) => ({ position: [0, 0.214, rz] })),
  )
  floorRibs.userData.skipPick = true
  trayGroup.add(floorRibs)

  // Multi-chamber extruded side impact crash-rail cross-section in (Z, Y) extruded along X
  const railProfile = new THREE.Shape()
  railProfile.moveTo(-0.03, 0.0)
  railProfile.lineTo(0.036, 0.0)
  railProfile.lineTo(0.036, 0.022)
  railProfile.lineTo(0.068, 0.022)
  railProfile.lineTo(0.068, 0.044)
  railProfile.lineTo(0.038, 0.044)
  railProfile.lineTo(0.038, 0.095)
  railProfile.lineTo(0.052, 0.095)
  railProfile.lineTo(0.052, 0.118)
  railProfile.lineTo(0.032, 0.118)
  railProfile.lineTo(0.032, 0.146)
  railProfile.lineTo(-0.03, 0.146)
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

  // Front and rear extruded crash bulkhead crossmembers + corner gussets
  const endBeamGeom = new THREE.BoxGeometry(0.068, 0.148, 1.36)
  const gussetGeom = new THREE.BoxGeometry(0.055, 0.12, 0.055)
  for (const xPos of [-1.01, 1.01]) {
    const beam = new THREE.Mesh(endBeamGeom, batteryRailMat)
    beam.position.set(xPos, 0.266, 0)
    trayGroup.add(beam)
    addWireframeOverlay(beam, endBeamGeom, 0x475569, 0.58, 20)

    for (const side of [-1, 1] as const) {
      const gusset = new THREE.Mesh(gussetGeom, batteryRailMat)
      gusset.position.set(xPos * 0.94, 0.266, side * 0.59)
      trayGroup.add(gusset)
    }
  }

  // Center structural spine & cross-module shear divider baffles
  const spineGeom = new THREE.BoxGeometry(1.96, 0.132, 0.052)
  const spineMesh = new THREE.Mesh(spineGeom, batteryRailMat)
  spineMesh.position.set(0, 0.266, 0)
  trayGroup.add(spineMesh)

  const baffleGeom = new THREE.BoxGeometry(0.016, 0.106, 1.18)
  const baffleTransforms: InstanceTransform[] = [-0.69, -0.46, -0.23, 0.0, 0.23, 0.46, 0.69].map(
    (bx) => ({ position: [bx, 0.264, 0] }),
  )
  const bafflesInst = createInstancedGeometryMesh(baffleGeom, trayFloorMat, baffleTransforms)
  bafflesInst.userData.skipPick = true
  trayGroup.add(bafflesInst)

  // Perimeter EPDM weather-seal flange gasket around top rim
  const gasketLongGeom = new THREE.BoxGeometry(2.02, 0.006, 0.028)
  for (const gz of [-0.618, 0.618]) {
    const gasket = new THREE.Mesh(gasketLongGeom, epdmSealMat)
    gasket.position.set(0, 0.34, gz)
    trayGroup.add(gasket)
  }

  // Outboard CNC perimeter bolt flange ears + M10 hex flange bolts
  const mountEarGeom = new THREE.BoxGeometry(0.082, 0.016, 0.072)
  const flangeCollarGeom = new THREE.CylinderGeometry(0.018, 0.018, 0.01, 12)
  const flangeBoltPositions: Array<[number, number, number]> = []
  const flangeCollarTransforms: InstanceTransform[] = []
  for (const xEar of [-0.88, -0.52, -0.18, 0.18, 0.52, 0.88]) {
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Mesh(mountEarGeom, batteryRailMat)
      ear.position.set(xEar, 0.214, side * 0.712)
      trayGroup.add(ear)
      addWireframeOverlay(ear, mountEarGeom, 0x64748b, 0.45, 20)
      flangeCollarTransforms.push({ position: [xEar, 0.224, side * 0.718] })
      flangeBoltPositions.push([xEar, 0.233, side * 0.718])
    }
  }
  const flangeCollars = createInstancedGeometryMesh(
    flangeCollarGeom,
    fastenerMat,
    flangeCollarTransforms,
  )
  flangeCollars.userData.skipPick = true
  trayGroup.add(flangeCollars)

  const flangeBolts = createInstancedHexFasteners(flangeBoltPositions, fastenerMat, 0.012, 0.014)
  flangeBolts.userData.skipPick = true
  trayGroup.add(flangeBolts)

  // 1B. Segmented Prismatic / Cylindrical Cell Modules + Compression Plates + Cell Cans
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
  const endPlateTransforms: InstanceTransform[] = []
  const tieStrapTransforms: InstanceTransform[] = []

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
      subPartId: 'battery_cell_modules',
      subPartName: 'Segmented Prismatic / Cylindrical Cell Modules',
      subComponentName: 'Segmented Prismatic / Cylindrical Cell Modules',
      explodeVector: new THREE.Vector3(0, 0.08, 0),
      moduleId: idx,
    }
    modulesSubGroup.add(modMesh)

    const highlight = addWireframeOverlay(modMesh, moduleGeom, 0xe6edf3, 0.32, 20)
    moduleMeshes.push(modMesh)
    moduleMaterials.push(modMat)
    moduleHighlightEdges.push(highlight)

    endPlateTransforms.push(
      { position: [modX - 0.105, 0.27, modZ] },
      { position: [modX + 0.105, 0.27, modZ] },
    )
    tieStrapTransforms.push(
      { position: [modX, 0.324, modZ - 0.21] },
      { position: [modX, 0.324, modZ + 0.21] },
    )

    // Collect 2x3 cell pillar & terminal coordinates per module (96 total instanced cells)
    for (const cxOff of [-0.055, 0.0, 0.055]) {
      for (const czOff of [-0.15, 0.15]) {
        cellCapPositions.push([modX + cxOff, 0.326, modZ + czOff])
        cellCoreTransforms.push({ position: [modX + cxOff, 0.274, modZ + czOff] })
      }
    }
  }

  const endPlateGeom = new THREE.BoxGeometry(0.006, 0.104, 0.515)
  const endPlatesInst = createInstancedGeometryMesh(endPlateGeom, moduleFrameMat, endPlateTransforms)
  endPlatesInst.userData.skipPick = true
  modulesSubGroup.add(endPlatesInst)

  const tieStrapGeom = new THREE.BoxGeometry(0.212, 0.005, 0.018)
  const tieStrapsInst = createInstancedGeometryMesh(tieStrapGeom, fastenerMat, tieStrapTransforms)
  tieStrapsInst.userData.skipPick = true
  modulesSubGroup.add(tieStrapsInst)

  const cellCoreGeom = new THREE.CylinderGeometry(0.022, 0.022, 0.098, 12)
  const cellCansInst = createInstancedGeometryMesh(cellCoreGeom, trayFloorMat, cellCoreTransforms)
  cellCansInst.userData.skipPick = true
  modulesSubGroup.add(cellCansInst)

  const cellCapsInst = createInstancedHexFasteners(cellCapPositions, fastenerMat, 0.012, 0.008)
  cellCapsInst.userData.skipPick = true
  modulesSubGroup.add(cellCapsInst)

  // 1C. Insulated Copper Inter-Module Busbars (Series Links + XLPE Shrouds + Collector Feeders)
  const busbarArrayGroup = new THREE.Group()
  batteryGroup.add(busbarArrayGroup)

  const linkGeom = new THREE.BoxGeometry(0.118, 0.008, 0.032)
  const clipGeom = new THREE.BoxGeometry(0.056, 0.015, 0.042)
  const strapTransforms: InstanceTransform[] = []
  const clipTransforms: InstanceTransform[] = []
  for (const rowSign of [-1, 1] as const) {
    const busZ = rowSign * 0.21
    for (let c = 0; c < 7; c++) {
      const linkX = startX + c * pitchX + pitchX * 0.5
      strapTransforms.push({ position: [linkX, 0.332, busZ] })
      clipTransforms.push({ position: [linkX, 0.333, busZ] })
    }
  }
  const strapsInst = createInstancedGeometryMesh(linkGeom, copperMat, strapTransforms)
  busbarArrayGroup.add(strapsInst)

  const clipsInst = createInstancedGeometryMesh(clipGeom, hvOrangeMat, clipTransforms)
  clipsInst.userData.skipPick = true
  busbarArrayGroup.add(clipsInst)

  // Rear insulated U-turn crossover copper busbar + orange shroud clamps
  const rearTurnCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(startX - 0.02, 0.332, -0.24),
    new THREE.Vector3(-0.92, 0.338, -0.16),
    new THREE.Vector3(-0.92, 0.338, 0.16),
    new THREE.Vector3(startX - 0.02, 0.332, 0.24),
  ])
  busbarArrayGroup.add(
    new THREE.Mesh(new THREE.TubeGeometry(rearTurnCurve, 22, 0.011, 8, false), copperMat),
  )
  const rearSleeveCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.905, 0.338, -0.14),
    new THREE.Vector3(-0.922, 0.338, 0.0),
    new THREE.Vector3(-0.905, 0.338, 0.14),
  ])
  busbarArrayGroup.add(
    new THREE.Mesh(new THREE.TubeGeometry(rearSleeveCurve, 14, 0.015, 8, false), hvOrangeMat),
  )

  // Front insulated collector bars routed into BDU contactor bay
  for (const signZ of [-1, 1] as const) {
    const frontLeadCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.82, 0.332, signZ * 0.22),
      new THREE.Vector3(0.88, 0.34, signZ * 0.2),
      new THREE.Vector3(0.94, 0.345, signZ * 0.18),
    ])
    busbarArrayGroup.add(
      new THREE.Mesh(new THREE.TubeGeometry(frontLeadCurve, 14, 0.011, 8, false), copperMat),
    )
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.018, 0.03), hvOrangeMat)
    shroud.position.set(0.885, 0.341, signZ * 0.2)
    busbarArrayGroup.add(shroud)
  }

  // 1D. HV Junction / Contactor Box with Pyrofuse, Current Shunt & MSD Plug
  const bduGroup = new THREE.Group()
  batteryGroup.add(bduGroup)

  const bduHousing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.024, 0.48), moduleFrameMat)
  bduHousing.position.set(0.955, 0.324, 0.0)
  bduGroup.add(bduHousing)

  const contactorGeom = new THREE.CylinderGeometry(0.028, 0.028, 0.056, 16)
  const contactorCapGeom = new THREE.CylinderGeometry(0.018, 0.022, 0.014, 14)
  for (const zContactor of [-0.19, 0.19]) {
    const body = new THREE.Mesh(contactorGeom, ceramicWhiteMat)
    body.position.set(0.955, 0.352, zContactor)
    bduGroup.add(body)
    addWireframeOverlay(body, contactorGeom, 0x64748b, 0.45, 20)

    const cap = new THREE.Mesh(contactorCapGeom, copperMat)
    cap.position.set(0.955, 0.384, zContactor)
    bduGroup.add(cap)
  }

  // Pre-charge ceramic resistor + miniature pre-charge relay
  const prechargeRes = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 0.052), ceramicWhiteMat)
  prechargeRes.position.set(0.93, 0.344, -0.01)
  bduGroup.add(prechargeRes)

  // Pyro-fuse disconnect cartridge + manganin current shunt
  const pyroBodyGeom = new THREE.BoxGeometry(0.052, 0.036, 0.088)
  const pyroBody = new THREE.Mesh(pyroBodyGeom, trayFloorMat)
  pyroBody.position.set(0.955, 0.346, -0.085)
  bduGroup.add(pyroBody)

  const pyroBand = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.014, 0.036), hvOrangeMat)
  pyroBand.position.set(0.955, 0.366, -0.085)
  bduGroup.add(pyroBand)

  const shuntPlate = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.012, 0.064), copperMat)
  shuntPlate.position.set(0.975, 0.346, 0.0)
  bduGroup.add(shuntPlate)

  // Manual Service Disconnect (MSD) safety plug with flip handle
  const msdBase = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.034, 0.078), trayFloorMat)
  msdBase.position.set(0.96, 0.346, 0.09)
  bduGroup.add(msdBase)
  const msdGripGeom = new THREE.BoxGeometry(0.054, 0.032, 0.062)
  const msdGrip = new THREE.Mesh(msdGripGeom, hvOrangeMat)
  msdGrip.position.set(0.965, 0.372, 0.09)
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

  // Smoked translucent inspection pane + stamped longitudinal cover stiffener ribs + breather valve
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

  const breatherValve = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.014, 12), fastenerMat)
  breatherValve.position.set(-0.88, 0.358, 0.0)
  topCoverGroup.add(breatherValve)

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

  // Tag every sub-part with subPartId, subPartName, subComponentName, and explodeVector BEFORE registerPartGroup
  tagSubPart(trayGroup, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subPartId: 'battery_tray_frame',
    subPartName: 'Extruded Al Structural Tray & Crash Beams',
    explodeVector: new THREE.Vector3(0, -0.18, 0),
  })
  tagSubPart(modulesSubGroup, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subPartId: 'battery_cell_modules',
    subPartName: 'Segmented Prismatic / Cylindrical Cell Modules',
    explodeVector: new THREE.Vector3(0, 0.08, 0),
  })
  // Preserve individual moduleId on the 16 cell module meshes
  for (let idx = 0; idx < moduleMeshes.length; idx++) {
    moduleMeshes[idx].userData.moduleId = idx
  }
  tagSubPart(busbarArrayGroup, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subPartId: 'battery_copper_busbars',
    subPartName: 'Insulated Copper Inter-Module Busbars',
    explodeVector: new THREE.Vector3(0, 0.19, 0),
  })
  tagSubPart(bduGroup, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subPartId: 'battery_hv_junction_pyrofuse',
    subPartName: 'HV Junction / Contactor Box & Pyrofuse',
    explodeVector: new THREE.Vector3(0.14, 0.27, 0),
  })
  tagSubPart(topCoverGroup, {
    partId: 'battery_pack',
    partName: 'HV Skateboard Battery Pack',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subPartId: 'battery_top_cover',
    subPartName: 'Removable Bolted Top Cover Plate',
    explodeVector: new THREE.Vector3(0, 0.46, 0),
  })

  registerPartGroup(
    batteryBinding,
    batteryGroup,
    new THREE.Vector3(0, -0.18, 0),
    'floor_pack',
    0,
    0,
    BATTERY_SUBSYSTEM,
    'Extruded Al Structural Tray & Crash Beams',
  )
  appendSubLocalExplode(batteryBinding, modulesSubGroup, new THREE.Vector3(0, 0.08, 0))
  appendSubLocalExplode(batteryBinding, busbarArrayGroup, new THREE.Vector3(0, 0.19, 0))
  appendSubLocalExplode(batteryBinding, bduGroup, new THREE.Vector3(0.14, 0.27, 0))
  appendSubLocalExplode(batteryBinding, topCoverGroup, new THREE.Vector3(0, 0.46, 0))

  // =========================================================================
  // 2. CENTRAL BMS MASTER PCB + SLAVE CSC BOARDS & WIRING HARNESSES
  // =========================================================================
  const bmsGroup = new THREE.Group()
  bmsGroup.position.set(0.94, 0.405, 0.0)
  root.add(bmsGroup)

  const bmsMat = makePartMat(0x283242, 0.76, 0.32, 0x38bdf8)
  const bmsPcbMat = makePartMat(0x0f5132, 0.25, 0.45, 0x10b981, 0.9)
  const bmsChipMat = makePartMat(0x11141a, 0.35, 0.55)
  const bmsLedMat = makePartMat(0x38bdf8, 0.25, 0.25, 0x38bdf8)
  bmsLedMat.emissiveIntensity = 0.65
  const bmsHdrMat = makePartMat(0x171c24, 0.6, 0.4)
  const bmsShieldMat = makeGlazingPartMat(0x1c2735, 0.28)
  const isoSpiMat = makePartMat(0x0ea5e9, 0.35, 0.42, 0x38bdf8)
  const senseHarnessMat = makePartMat(0xd97706, 0.35, 0.48, 0xf59e0b)

  const bmsBoxSubGroup = new THREE.Group()
  const bmsBoxGeom = new THREE.BoxGeometry(0.18, 0.048, 0.38)
  bmsBoxSubGroup.add(new THREE.Mesh(bmsBoxGeom, bmsMat))
  addWireframeOverlay(bmsBoxSubGroup, bmsBoxGeom, 0x38bdf8, 0.55, 20)
  bmsGroup.add(bmsBoxSubGroup)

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

  const ledMesh = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.014, 0.26), bmsLedMat)
  ledMesh.position.set(0.072, 0.032, 0)
  bmsPcbSubGroup.add(ledMesh)

  const hdrGeom = new THREE.BoxGeometry(0.042, 0.026, 0.068)
  for (const zOff of [-0.12, 0.12]) {
    const hdr = new THREE.Mesh(hdrGeom, bmsHdrMat)
    hdr.position.set(-0.062, 0.034, zOff)
    bmsPcbSubGroup.add(hdr)
  }
  bmsGroup.add(bmsPcbSubGroup)

  const bmsLidSubGroup = new THREE.Group()
  const bmsLidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.178, 0.01, 0.376), bmsShieldMat)
  bmsLidMesh.position.set(0, 0.045, 0)
  bmsLidSubGroup.add(bmsLidMesh)
  bmsGroup.add(bmsLidSubGroup)

  // Distributed Slave CSC boards seated cleanly atop cell module banks
  const slaveBmsGroup = new THREE.Group()
  root.add(slaveBmsGroup)
  const slavePcbSubGroup = new THREE.Group()
  slaveBmsGroup.add(slavePcbSubGroup)

  const slavePcbGeom = new THREE.BoxGeometry(0.26, 0.009, 0.125)
  const slaveIcsGeom = new THREE.BoxGeometry(0.034, 0.011, 0.034)
  const slaveHdrGeom = new THREE.BoxGeometry(0.024, 0.014, 0.046)
  for (const sx of [-0.57, 0.12]) {
    for (const sz of [-0.31, 0.31]) {
      const board = new THREE.Mesh(slavePcbGeom, bmsPcbMat)
      board.position.set(sx, 0.34, sz)
      slavePcbSubGroup.add(board)
      addWireframeOverlay(board, slavePcbGeom, 0x38bdf8, 0.42, 20)

      const afe = new THREE.Mesh(slaveIcsGeom, bmsChipMat)
      afe.position.set(sx, 0.348, sz)
      slavePcbSubGroup.add(afe)

      for (const hx of [-0.1, 0.1]) {
        const cscHdr = new THREE.Mesh(slaveHdrGeom, bmsHdrMat)
        cscHdr.position.set(sx + hx, 0.347, sz)
        slavePcbSubGroup.add(cscHdr)
      }
    }
  }

  // BMS isoSPI daisy-chain trunk + cell-sense wiring harnesses
  const harnessSubGroup = new THREE.Group()
  slaveBmsGroup.add(harnessSubGroup)
  for (const sz of [-0.31, 0.31]) {
    const isoCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.46, 0.344, sz),
      new THREE.Vector3(-0.18, 0.347, sz * 0.85),
      new THREE.Vector3(0.24, 0.347, sz * 0.85),
      new THREE.Vector3(0.84, 0.39, sz * 0.42),
    ])
    harnessSubGroup.add(
      new THREE.Mesh(new THREE.TubeGeometry(isoCurve, 24, 0.006, 6, false), isoSpiMat),
    )

    for (const sx of [-0.57, 0.12]) {
      for (const branchX of [-0.12, 0.12]) {
        const senseCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx + branchX * 0.8, 0.344, sz),
          new THREE.Vector3(sx + branchX * 1.1, 0.342, sz * 0.82),
          new THREE.Vector3(sx + branchX * 1.2, 0.333, sz * 0.68),
        ])
        harnessSubGroup.add(
          new THREE.Mesh(new THREE.TubeGeometry(senseCurve, 10, 0.0042, 6, false), senseHarnessMat),
        )
      }
    }
  }

  const bmsBinding = createPartBinding(
    'bms_controller',
    'Battery Management System (BMS)',
    'energy_charging',
    true,
    bmsGroup.position.clone(),
  )
  bmsBinding.solidMaterials.push(
    bmsMat,
    bmsHdrMat,
    bmsPcbMat,
    bmsChipMat,
    bmsShieldMat,
    isoSpiMat,
    senseHarnessMat,
  )

  tagSubPart(bmsBoxSubGroup, {
    partId: 'bms_controller',
    partName: 'Battery Management System (BMS)',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subPartId: 'bms_master_enclosure',
    subPartName: 'BMS Master Die-Cast Housing',
    explodeVector: new THREE.Vector3(-0.06, 0.28, 0.0),
  })
  tagSubPart(bmsPcbSubGroup, {
    partId: 'bms_controller',
    partName: 'Battery Management System (BMS)',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subPartId: 'bms_master_pcb',
    subPartName: 'Central BMS Master Controller PCB',
    explodeVector: new THREE.Vector3(0, 0.07, 0),
  })
  tagSubPart(bmsLidSubGroup, {
    partId: 'bms_controller',
    partName: 'Battery Management System (BMS)',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subPartId: 'bms_shield_cover',
    subPartName: 'BMS EMI Shield Cover',
    explodeVector: new THREE.Vector3(0, 0.14, 0),
  })
  tagSubPart(slavePcbSubGroup, {
    partId: 'bms_controller',
    partName: 'Battery Management System (BMS)',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subPartId: 'bms_slave_csc',
    subPartName: 'Cell-Monitoring Slave (CSC) Boards',
    explodeVector: new THREE.Vector3(0, 0.24, 0),
  })
  tagSubPart(harnessSubGroup, {
    partId: 'bms_controller',
    partName: 'Battery Management System (BMS)',
    category: 'energy_charging',
    subsystem: BATTERY_SUBSYSTEM,
    subPartId: 'bms_wiring_harness',
    subPartName: 'BMS isoSPI & Cell-Sense Wiring Harnesses',
    explodeVector: new THREE.Vector3(0, 0.3, 0),
  })

  registerPartGroup(
    bmsBinding,
    bmsGroup,
    new THREE.Vector3(-0.06, 0.28, 0.0),
    'bulkhead',
    0,
    0,
    BATTERY_SUBSYSTEM,
    'Central BMS Master Controller PCB',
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
    'Cell-Monitoring Slave (CSC) Boards',
  )
  appendSubLocalExplode(bmsBinding, harnessSubGroup, new THREE.Vector3(0, 0.06, 0))

  // =========================================================================
  // 3. SERPENTINE LIQUID-COOLING COLD PLATE (Underneath Pack Floor)
  // =========================================================================
  const coldPlateGroup = new THREE.Group()
  coldPlateGroup.position.set(0, 0.168, 0)
  root.add(coldPlateGroup)

  const coldPlateMat = makePartMat(0x526174, 0.9, 0.23, 0x38bdf8, 1.45)
  const coldChannelMat = makePartMat(0x0ea5e9, 0.7, 0.28, 0x38bdf8, 1.35)
  const timPadMat = makePartMat(0x1e4d6b, 0.2, 0.65, 0x38bdf8, 0.9)

  const coldPlateBaseSub = new THREE.Group()
  const plateGeom = new THREE.BoxGeometry(1.98, 0.012, 1.18)
  coldPlateBaseSub.add(new THREE.Mesh(plateGeom, coldPlateMat))
  addWireframeOverlay(coldPlateBaseSub, plateGeom, 0x38bdf8, 0.58, 20)
  coldPlateGroup.add(coldPlateBaseSub)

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
  coldPlateGroup.add(serpTubeSubGroup)

  const portsSubGroup = new THREE.Group()
  const manifoldBlockGeom = new THREE.BoxGeometry(0.036, 0.028, 0.058)
  const manifoldPortGeom = new THREE.CylinderGeometry(0.017, 0.017, 0.068, 12)
  manifoldPortGeom.rotateZ(Math.PI / 2)
  const oRingGeom = new THREE.TorusGeometry(0.018, 0.003, 8, 16)
  oRingGeom.rotateY(Math.PI / 2)
  for (const zOff of [-0.46, 0.46]) {
    const block = new THREE.Mesh(manifoldBlockGeom, coldPlateMat)
    block.position.set(0.99, -0.004, zOff)
    portsSubGroup.add(block)

    const port = new THREE.Mesh(manifoldPortGeom, coldChannelMat)
    port.position.set(1.025, -0.004, zOff)
    portsSubGroup.add(port)

    const oRing = new THREE.Mesh(oRingGeom, epdmSealMat)
    oRing.position.set(1.045, -0.004, zOff)
    portsSubGroup.add(oRing)
  }
  coldPlateGroup.add(portsSubGroup)

  const coldPlateBinding = createPartBinding(
    'battery_thermal_plate',
    'Serpentine Liquid Cold Plate & TIM',
    'thermal_cabin',
    false,
    coldPlateGroup.position.clone(),
  )
  coldPlateBinding.solidMaterials.push(coldPlateMat, coldChannelMat, timPadMat, epdmSealMat)
  tagSubPart(coldPlateBaseSub, {
    partId: 'battery_thermal_plate',
    partName: 'Serpentine Liquid Cold Plate & TIM',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'cold_plate_base',
    subPartName: 'Brazed Aluminum Cold Plate Base',
    explodeVector: new THREE.Vector3(0, -0.34, 0),
  })
  tagSubPart(timSubGroup, {
    partId: 'battery_thermal_plate',
    partName: 'Serpentine Liquid Cold Plate & TIM',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'cold_plate_tim_pad',
    subPartName: 'Silicone Thermal Interface Pad (TIM)',
    explodeVector: new THREE.Vector3(0, 0.12, 0),
  })
  tagSubPart(serpTubeSubGroup, {
    partId: 'battery_thermal_plate',
    partName: 'Serpentine Liquid Cold Plate & TIM',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'cold_plate_serpentine',
    subPartName: 'Serpentine Liquid-Cooling Channels',
    explodeVector: new THREE.Vector3(0, -0.09, 0),
  })
  tagSubPart(portsSubGroup, {
    partId: 'battery_thermal_plate',
    partName: 'Serpentine Liquid Cold Plate & TIM',
    category: 'thermal_cabin',
    subsystem: THERMAL_SUBSYSTEM,
    subPartId: 'cold_plate_ports',
    subPartName: 'Coolant Inlet / Outlet Manifold Ports',
    explodeVector: new THREE.Vector3(0.14, -0.09, 0),
  })

  registerPartGroup(
    coldPlateBinding,
    coldPlateGroup,
    new THREE.Vector3(0, -0.34, 0),
    'floor_pack',
    0,
    0,
    THERMAL_SUBSYSTEM,
    'Serpentine Liquid-Cooling Cold Plate',
  )
  appendSubLocalExplode(coldPlateBinding, timSubGroup, new THREE.Vector3(0, 0.12, 0))
  appendSubLocalExplode(coldPlateBinding, serpTubeSubGroup, new THREE.Vector3(0, -0.09, 0))
  appendSubLocalExplode(coldPlateBinding, portsSubGroup, new THREE.Vector3(0.14, -0.09, 0))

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
