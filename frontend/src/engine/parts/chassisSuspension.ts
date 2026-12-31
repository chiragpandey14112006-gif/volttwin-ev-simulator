import * as THREE from 'three'
import {
  addWireframeOverlay,
  appendSubLocalExplode,
  createInstancedHexFasteners,
  createPartBinding,
  createPleatedBootGeometry,
  registerPartGroup,
  tagSubAssembly,
} from '../vehicle/geometryUtils'
import { makePartMat } from '../vehicle/materials'
import {
  BASE_AXLE_HALF_X,
  type ChassisCornerKinematics,
  type PartVisualBinding,
  WHEEL_RADIUS_M,
} from '../vehicle/types'

export interface ChassisSuspensionBuildResult {
  cageBinding: PartVisualBinding
  strutBinding: PartVisualBinding
  epsBinding: PartVisualBinding
  strutSpringMat: THREE.MeshStandardMaterial
  strutDynamicGroups: Array<{ group: THREE.Group; baseY: number }>
  frontSubframe: THREE.Group
  rearSubframe: THREE.Group
  swayBarFront: THREE.Group
  swayBarRear: THREE.Group
  steeringRackGroup: THREE.Group
  steeringRackBody: THREE.Group
  corners: ChassisCornerKinematics[]
}

const BODY_SUBSYSTEM = 'Body/Aero/ADAS'
const CHASSIS_SUBSYSTEM = 'Chassis/Suspension/Brakes'

function createHelicalSpringGeometry(
  coilRadius: number,
  wireRadius: number,
  height: number,
  turns = 7.5,
): THREE.TubeGeometry {
  const steps = Math.round(turns * 18)
  const pts: THREE.Vector3[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const theta = t * turns * Math.PI * 2
    const y = t * height
    pts.push(new THREE.Vector3(Math.cos(theta) * coilRadius, y, Math.sin(theta) * coilRadius))
  }
  const curve = new THREE.CatmullRomCurve3(pts)
  return new THREE.TubeGeometry(curve, steps, wireRadius, 8, false)
}

function createWishboneArmGeometry(side: number, spanZ: number, wide = true): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  const halfFore = wide ? 0.14 : 0.055
  const s = side
  if (s > 0) {
    shape.moveTo(-halfFore, 0.0)
    shape.lineTo(halfFore, 0.0)
    shape.lineTo(0.026, spanZ)
    shape.lineTo(-0.026, spanZ)
  } else {
    shape.moveTo(-0.026, -spanZ)
    shape.lineTo(0.026, -spanZ)
    shape.lineTo(halfFore, 0.0)
    shape.lineTo(-halfFore, 0.0)
  }
  shape.closePath()
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
  })
  geom.rotateX(Math.PI / 2)
  geom.translate(0, 0.009, 0)
  return geom
}

function buildHydroformedSubframe(
  frameMat: THREE.Material,
  bushingMat: THREE.Material,
): THREE.Group {
  const sub = new THREE.Group()

  // Left and right swept hydroformed aluminum cradle rails at z = ±0.295
  const railCurveGeom = (side: number) => {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.26, 0.03, side * 0.34),
      new THREE.Vector3(-0.12, 0.015, side * 0.295),
      new THREE.Vector3(0.12, 0.015, side * 0.295),
      new THREE.Vector3(0.24, 0.04, side * 0.32),
    ])
    return new THREE.TubeGeometry(c, 22, 0.022, 8, false)
  }
  for (const side of [-1, 1] as const) {
    const rg = railCurveGeom(side)
    const rail = new THREE.Mesh(rg, frameMat)
    sub.add(rail)
    addWireframeOverlay(rail, rg, 0x94a3b8, 0.42, 22)

    const bush = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.042, 12), bushingMat)
    bush.position.set(0.22, 0.04, side * 0.32)
    sub.add(bush)
  }

  // Front & rear welded hydroformed crossmembers with lightening pocket flanges
  const xMemberGeom = new THREE.BoxGeometry(0.055, 0.032, 0.65)
  for (const mx of [-0.21, 0.21]) {
    const xm = new THREE.Mesh(xMemberGeom, frameMat)
    xm.position.set(mx, 0.02, 0)
    sub.add(xm)
    addWireframeOverlay(xm, xMemberGeom, 0x94a3b8, 0.45, 20)
  }

  return sub
}

function buildSwayBarAssembly(
  barMat: THREE.Material,
  linkMat: THREE.Material,
  bushingMat: THREE.Material,
): THREE.Group {
  const grp = new THREE.Group()
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.12, 0.02, -0.58),
    new THREE.Vector3(0.0, 0.0, -0.52),
    new THREE.Vector3(0.02, 0.0, -0.28),
    new THREE.Vector3(0.02, 0.0, 0.28),
    new THREE.Vector3(0.0, 0.0, 0.52),
    new THREE.Vector3(-0.12, 0.02, 0.58),
  ])
  const barGeom = new THREE.TubeGeometry(curve, 34, 0.011, 8, false)
  grp.add(new THREE.Mesh(barGeom, barMat))

  const dBushGeom = new THREE.BoxGeometry(0.034, 0.028, 0.036)
  const dropLinkGeom = new THREE.CylinderGeometry(0.006, 0.006, 0.095, 8)
  for (const side of [-1, 1] as const) {
    const bush = new THREE.Mesh(dBushGeom, bushingMat)
    bush.position.set(0.02, 0.0, side * 0.29)
    grp.add(bush)

    const drop = new THREE.Mesh(dropLinkGeom, linkMat)
    drop.position.set(-0.12, 0.065, side * 0.58)
    grp.add(drop)
  }
  return grp
}

export function buildChassisAndSuspensionAssembly(root: THREE.Group): ChassisSuspensionBuildResult {
  // Isolated materials per DesignPartId
  const cageMat = makePartMat(0x334155, 0.82, 0.3, 0x38bdf8, 1.35)
  const subframeAluMat = makePartMat(0x6b7a8f, 0.88, 0.25, 0x38bdf8, 1.45)
  const crashCanMat = makePartMat(0x94a3b8, 0.9, 0.22, 0x000000, 1.5)
  const cageBushMat = makePartMat(0x11151b, 0.1, 0.84)

  const suspArmMat = makePartMat(0x4b5563, 0.84, 0.28, 0x000000, 1.35)
  const damperBodyMat = makePartMat(0x1e2530, 0.78, 0.34)
  const pistonChromeMat = makePartMat(0xdbe4ef, 0.96, 0.12, 0x000000, 1.65)
  const strutSpringMat = makePartMat(0x38bdf8, 0.68, 0.3, 0x38bdf8, 1.35)
  const swayBarMat = makePartMat(0x2d3748, 0.82, 0.28, 0x000000, 1.3)
  const suspBushMat = makePartMat(0x101318, 0.08, 0.88)

  const epsRackMat = makePartMat(0x526174, 0.88, 0.24, 0x38bdf8, 1.45)
  const epsMotorMat = makePartMat(0x222b38, 0.74, 0.34)
  const epsBootMat = makePartMat(0x10141a, 0.08, 0.88)

  // =========================================================================
  // 1. BODY SAFETY CAGE + HYDROFORMED SUBFRAMES + CRUSH-CAN CRASH BEAM
  // =========================================================================
  const cageGroup = new THREE.Group()
  root.add(cageGroup)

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
    const roofZ = side * 0.6
    const waistZ = side * 0.68
    addStrutBeam(new THREE.Vector3(-1.08, 0.27, sillZ), new THREE.Vector3(1.08, 0.27, sillZ), 0.028)
    addStrutBeam(new THREE.Vector3(0.28, 1.5, roofZ), new THREE.Vector3(-1.18, 1.49, roofZ), 0.022)
    addStrutBeam(new THREE.Vector3(1.0, 0.94, waistZ), new THREE.Vector3(0.28, 1.5, roofZ), 0.022)
    addStrutBeam(new THREE.Vector3(-0.32, 0.28, sillZ), new THREE.Vector3(-0.32, 1.5, roofZ), 0.024)
    addStrutBeam(new THREE.Vector3(-1.18, 1.49, roofZ), new THREE.Vector3(-1.68, 0.98, waistZ), 0.022)
    addStrutBeam(new THREE.Vector3(1.06, 0.56, side * 0.56), new THREE.Vector3(1.9, 0.56, side * 0.5), 0.024)
    addStrutBeam(new THREE.Vector3(-1.06, 0.54, side * 0.56), new THREE.Vector3(-1.88, 0.56, side * 0.52), 0.024)
  }
  addStrutBeam(new THREE.Vector3(0.28, 1.5, -0.6), new THREE.Vector3(0.28, 1.5, 0.6), 0.02)
  addStrutBeam(new THREE.Vector3(-0.32, 1.5, -0.6), new THREE.Vector3(-0.32, 1.5, 0.6), 0.02)
  addStrutBeam(new THREE.Vector3(-1.18, 1.49, -0.6), new THREE.Vector3(-1.18, 1.49, 0.6), 0.02)
  addStrutBeam(new THREE.Vector3(-1.88, 0.56, -0.54), new THREE.Vector3(-1.88, 0.56, 0.54), 0.026)

  // Hydroformed Front & Rear Aluminum Subframes (aligned dynamically with axles & track_width_mm)
  const frontSubframe = buildHydroformedSubframe(subframeAluMat, cageBushMat)
  frontSubframe.position.set(BASE_AXLE_HALF_X, 0.255, 0)
  root.add(frontSubframe)

  const rearSubframe = buildHydroformedSubframe(subframeAluMat, cageBushMat)
  rearSubframe.position.set(-BASE_AXLE_HALF_X, 0.265, 0)
  root.add(rearSubframe)

  // Front Extruded Aluminum Bumper Crash Beam + Twin Hexagonal Accordion Crush-Cans
  const frontCrashGroup = new THREE.Group()
  frontCrashGroup.position.set(1.95, 0.54, 0)
  const beamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.08, 0, -0.62),
    new THREE.Vector3(0.03, 0, -0.34),
    new THREE.Vector3(0.06, 0, 0),
    new THREE.Vector3(0.03, 0, 0.34),
    new THREE.Vector3(-0.08, 0, 0.62),
  ])
  const beamTube = new THREE.TubeGeometry(beamCurve, 24, 0.032, 8, false)
  frontCrashGroup.add(new THREE.Mesh(beamTube, crashCanMat))
  addWireframeOverlay(frontCrashGroup, beamTube, 0x94a3b8, 0.5, 22)

  const crushCanGeom = new THREE.CylinderGeometry(0.038, 0.044, 0.13, 8)
  crushCanGeom.rotateZ(Math.PI / 2)
  const crushPlateGeom = new THREE.BoxGeometry(0.012, 0.11, 0.11)
  for (const cz of [-0.49, 0.49]) {
    const can = new THREE.Mesh(crushCanGeom, subframeAluMat)
    can.position.set(-0.065, 0, cz)
    frontCrashGroup.add(can)
    addWireframeOverlay(can, crushCanGeom, 0x64748b, 0.45, 20)

    const flg = new THREE.Mesh(crushPlateGeom, crashCanMat)
    flg.position.set(-0.13, 0, cz)
    frontCrashGroup.add(flg)
  }
  root.add(frontCrashGroup)

  const cageBinding = createPartBinding(
    'body_safety_cage',
    'High-Tensile Safety Cage',
    'body_safety',
    false,
    new THREE.Vector3(-0.32, 1.25, 0.62),
  )
  cageBinding.solidMaterials.push(cageMat, subframeAluMat, crashCanMat, cageBushMat)

  registerPartGroup(
    cageBinding,
    cageGroup,
    new THREE.Vector3(0, 0.24, 0),
    'cage',
    0,
    0,
    BODY_SUBSYSTEM,
    'UHSS Boron Monocoque Safety Cage',
  )
  registerPartGroup(
    cageBinding,
    frontSubframe,
    new THREE.Vector3(0.08, -0.18, 0),
    'front_axle',
    0,
    0,
    BODY_SUBSYSTEM,
    'Hydroformed Front Aluminum Subframe',
  )
  registerPartGroup(
    cageBinding,
    rearSubframe,
    new THREE.Vector3(-0.08, -0.18, 0),
    'rear_axle',
    0,
    0,
    BODY_SUBSYSTEM,
    'Hydroformed Rear Aluminum Subframe',
  )
  registerPartGroup(
    cageBinding,
    frontCrashGroup,
    new THREE.Vector3(0.32, 0.04, 0),
    'front_overhang',
    0,
    0,
    BODY_SUBSYSTEM,
    'Extruded Crush-Can Front Crash Beam',
  )

  // =========================================================================
  // 2. SUSPENSION (Double Wishbone / Multi-Link, True Helical Coilovers, Sway Bars)
  // =========================================================================
  const strutBinding = createPartBinding(
    'suspension_struts',
    'Double-Wishbone / Multi-Link Coilovers',
    'chassis_brakes',
    true,
    new THREE.Vector3(BASE_AXLE_HALF_X, 0.54, 0.56),
  )
  strutBinding.solidMaterials.push(
    suspArmMat,
    damperBodyMat,
    pistonChromeMat,
    strutSpringMat,
    swayBarMat,
    suspBushMat,
  )

  const strutDynamicGroups: Array<{ group: THREE.Group; baseY: number }> = []
  const corners: ChassisCornerKinematics[] = []

  // Shared true helical coilover spring geometry (TubeGeometry spiral along 0..baseCoiloverLen)
  const baseCoiloverLen = 0.36
  const helicalCoilGeom = createHelicalSpringGeometry(0.044, 0.0075, baseCoiloverLen * 0.62, 7.5)
  const damperCylinderGeom = new THREE.CylinderGeometry(0.025, 0.025, baseCoiloverLen * 0.58, 14)
  const pistonShaftGeom = new THREE.CylinderGeometry(0.013, 0.013, baseCoiloverLen * 0.52, 12)
  const topHatGeom = new THREE.CylinderGeometry(0.056, 0.048, 0.024, 16)
  const studPositions: Array<[number, number, number]> = [
    [0.036, 0.016, 0],
    [-0.018, 0.016, 0.031],
    [-0.018, 0.016, -0.031],
  ]

  const cornerDefs: Array<{ x: number; z: number; signX: number; side: number }> = [
    { x: BASE_AXLE_HALF_X, z: 0.79, signX: 1, side: 1 },
    { x: BASE_AXLE_HALF_X, z: -0.79, signX: 1, side: -1 },
    { x: -BASE_AXLE_HALF_X, z: 0.79, signX: -1, side: 1 },
    { x: -BASE_AXLE_HALF_X, z: -0.79, signX: -1, side: -1 },
  ]

  for (const spec of cornerDefs) {
    const isFront = spec.signX > 0
    // Corner root anchored longitudinally at axle X; children align in exact vehicle YZ coordinates
    const cornerSuspRoot = new THREE.Group()
    cornerSuspRoot.position.set(spec.x, 0, 0)
    root.add(cornerSuspRoot)

    // 2A. Lower Control A-Arm (Front Wishbone / Rear Multi-Link Lower Blade)
    const zInner = spec.side * 0.295
    const yInner = 0.29
    const zOuter = spec.side * 0.695
    const yOuter = WHEEL_RADIUS_M - 0.068
    const dzArm = Math.abs(zOuter - zInner)
    const dyArm = yOuter - yInner
    const baseArmSpan = Math.hypot(dzArm, dyArm)

    const armPivotGroup = new THREE.Group()
    armPivotGroup.position.set(0, yInner, zInner)
    armPivotGroup.rotation.x = spec.side * Math.atan2(-dyArm, dzArm)

    const armGeom = createWishboneArmGeometry(spec.side, baseArmSpan, true)
    const armMesh = new THREE.Mesh(armGeom, suspArmMat)
    armPivotGroup.add(armMesh)
    addWireframeOverlay(armMesh, armGeom, 0x64748b, 0.45, 22)

    if (!isFront) {
      // Rear Multi-Link: additional fore trailing blade + upper camber link + toe link
      const toeLink = new THREE.Mesh(createWishboneArmGeometry(spec.side, baseArmSpan, false), suspArmMat)
      toeLink.position.set(-0.09, 0.025, 0)
      armPivotGroup.add(toeLink)
    }

    const innerBush = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.044, 12).rotateZ(Math.PI / 2),
      suspBushMat,
    )
    armPivotGroup.add(innerBush)
    cornerSuspRoot.add(armPivotGroup)

    // 2B. Upper Control Arm (Front Double Wishbone / Rear Upper Camber Arm)
    const uInnerZ = spec.side * 0.34
    const uInnerY = 0.42
    const uOuterZ = spec.side * 0.695
    const uOuterY = WHEEL_RADIUS_M + 0.075
    const dzUp = Math.abs(uOuterZ - uInnerZ)
    const dyUp = uOuterY - uInnerY
    const baseUpperSpan = Math.hypot(dzUp, dyUp)

    const upperArmPivotGroup = new THREE.Group()
    upperArmPivotGroup.position.set(isFront ? -0.01 : 0.02, uInnerY, uInnerZ)
    upperArmPivotGroup.rotation.x = spec.side * Math.atan2(-dyUp, dzUp)
    const upperArmGeom = createWishboneArmGeometry(spec.side, baseUpperSpan, false)
    upperArmPivotGroup.add(new THREE.Mesh(upperArmGeom, suspArmMat))
    addWireframeOverlay(upperArmPivotGroup, upperArmGeom, 0x64748b, 0.4, 22)
    cornerSuspRoot.add(upperArmPivotGroup)

    // 2C. Helical Coilover Strut (Damper Cylinder + Chrome Piston + TubeGeometry Helical Coil)
    const zBot = spec.side * 0.655
    const yBot = WHEEL_RADIUS_M + 0.04
    const zTop = spec.side * 0.52
    const yTop = 0.7
    const dyCoil = yTop - yBot
    const dzCoil = zTop - zBot
    const actualCoilLen = Math.hypot(dyCoil, dzCoil)

    const coiloverGroup = new THREE.Group()
    coiloverGroup.position.set(0, yBot, zBot)
    coiloverGroup.rotation.x = Math.atan2(dzCoil, dyCoil)
    coiloverGroup.scale.y = actualCoilLen / baseCoiloverLen

    const oscGroup = new THREE.Group()
    const damperBody = new THREE.Mesh(damperCylinderGeom, damperBodyMat)
    damperBody.position.y = baseCoiloverLen * 0.3
    oscGroup.add(damperBody)

    const pistonRod = new THREE.Mesh(pistonShaftGeom, pistonChromeMat)
    pistonRod.position.y = baseCoiloverLen * 0.72
    oscGroup.add(pistonRod)

    const coilMesh = new THREE.Mesh(helicalCoilGeom, strutSpringMat)
    coilMesh.position.y = baseCoiloverLen * 0.24
    oscGroup.add(coilMesh)

    const topHat = new THREE.Mesh(topHatGeom, damperBodyMat)
    topHat.position.y = baseCoiloverLen * 0.96
    oscGroup.add(topHat)

    const studs = createInstancedHexFasteners(studPositions, pistonChromeMat, 0.006, 0.012)
    studs.position.y = baseCoiloverLen * 0.97
    studs.userData.skipPick = true
    oscGroup.add(studs)

    coiloverGroup.add(oscGroup)
    cornerSuspRoot.add(coiloverGroup)
    strutDynamicGroups.push({ group: oscGroup, baseY: 0 })

    tagSubAssembly(armPivotGroup, {
      partId: 'suspension_struts',
      partName: 'Double-Wishbone / Multi-Link Coilovers',
      category: 'chassis_brakes',
      subsystem: CHASSIS_SUBSYSTEM,
      subComponentName: isFront ? 'Front Forged Lower Wishbone A-Arm' : 'Rear Multi-Link Control Arms',
      explodeVector: new THREE.Vector3(0, 0.1, spec.side * 0.16),
    })
    tagSubAssembly(upperArmPivotGroup, {
      partId: 'suspension_struts',
      partName: 'Double-Wishbone / Multi-Link Coilovers',
      category: 'chassis_brakes',
      subsystem: CHASSIS_SUBSYSTEM,
      subComponentName: isFront ? 'Front Upper Wishbone A-Arm' : 'Rear Upper Camber Link',
      explodeVector: new THREE.Vector3(0, 0.16, spec.side * 0.14),
    })
    tagSubAssembly(coiloverGroup, {
      partId: 'suspension_struts',
      partName: 'Double-Wishbone / Multi-Link Coilovers',
      category: 'chassis_brakes',
      subsystem: CHASSIS_SUBSYSTEM,
      subComponentName: 'Helical Coilover Spring & Hydraulic Damper',
      explodeVector: new THREE.Vector3(0, 0.2, spec.side * 0.12),
    })

    registerPartGroup(
      strutBinding,
      cornerSuspRoot,
      new THREE.Vector3(0, 0.14, spec.side * 0.12),
      'corner_strut',
      spec.signX,
      spec.side,
      CHASSIS_SUBSYSTEM,
      isFront ? 'Front Coilover & Wishbone Corner' : 'Rear Multi-Link Coilover Corner',
    )
    appendSubLocalExplode(
      strutBinding,
      armPivotGroup,
      new THREE.Vector3(0, -0.06, spec.side * 0.1),
    )
    appendSubLocalExplode(
      strutBinding,
      upperArmPivotGroup,
      new THREE.Vector3(0, 0.1, spec.side * 0.1),
    )
    appendSubLocalExplode(
      strutBinding,
      coiloverGroup,
      new THREE.Vector3(0, 0.18, spec.side * 0.06),
    )
    appendSubLocalExplode(
      strutBinding,
      coilMesh,
      new THREE.Vector3(0, 0.09, 0),
    )

    corners.push({
      signX: spec.signX,
      side: spec.side,
      baseArmSpan,
      baseUpperSpan,
      baseCoiloverLen,
      baseTieRodSpan: 0.27,
      armPivotGroup,
      upperArmPivotGroup,
      coiloverGroup,
      tieRodPivotGroup: null,
    })
  }

  // Front & Rear Anti-Roll Sway Bars + Drop Links
  const swayBarFront = buildSwayBarAssembly(swayBarMat, suspArmMat, suspBushMat)
  swayBarFront.position.set(BASE_AXLE_HALF_X + 0.1, 0.285, 0)
  root.add(swayBarFront)

  const swayBarRear = buildSwayBarAssembly(swayBarMat, suspArmMat, suspBushMat)
  swayBarRear.position.set(-BASE_AXLE_HALF_X - 0.1, 0.295, 0)
  swayBarRear.rotation.y = Math.PI
  root.add(swayBarRear)

  registerPartGroup(
    strutBinding,
    swayBarFront,
    new THREE.Vector3(0.08, -0.14, 0),
    'front_axle',
    0,
    0,
    CHASSIS_SUBSYSTEM,
    'Front Anti-Roll Sway Bar & Drop Links',
  )
  registerPartGroup(
    strutBinding,
    swayBarRear,
    new THREE.Vector3(-0.08, -0.14, 0),
    'rear_axle',
    0,
    0,
    CHASSIS_SUBSYSTEM,
    'Rear Anti-Roll Sway Bar & Drop Links',
  )

  // =========================================================================
  // 3. ELECTRIC POWER STEERING (Rack & Pinion, Pleated Boots, Articulating Tie Rods, Column)
  // =========================================================================
  const epsGroup = new THREE.Group()
  epsGroup.position.set(BASE_AXLE_HALF_X - 0.17, 0.34, 0.0)
  root.add(epsGroup)

  const steeringRackBody = new THREE.Group()
  epsGroup.add(steeringRackBody)

  const rackGeom = new THREE.CylinderGeometry(0.023, 0.023, 0.88, 16)
  rackGeom.rotateX(Math.PI / 2)
  const rackTube = new THREE.Mesh(rackGeom, epsRackMat)
  steeringRackBody.add(rackTube)
  addWireframeOverlay(rackTube, rackGeom, 0x94a3b8, 0.5, 20)

  // Dual-pinion BLDC powerpack motor & ECU housing
  const assistGeom = new THREE.CylinderGeometry(0.038, 0.038, 0.15, 16)
  assistGeom.rotateX(Math.PI / 2)
  const assistMesh = new THREE.Mesh(assistGeom, epsMotorMat)
  assistMesh.position.set(0.022, -0.008, -0.22)
  steeringRackBody.add(assistMesh)

  const pinionTower = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.075, 14), epsRackMat)
  pinionTower.position.set(-0.02, 0.025, 0.35)
  pinionTower.rotation.z = -0.35
  steeringRackBody.add(pinionTower)

  const rackBootGeom = createPleatedBootGeometry(0.014, 0.028, 0.048)
  for (const side of [-1, 1] as const) {
    const boot = new THREE.Mesh(rackBootGeom, epsBootMat)
    boot.position.set(0, 0, side * 0.44)
    if (side < 0) boot.scale.z = -1
    steeringRackBody.add(boot)
  }

  // Articulating Inner & Outer Tie Rods connecting rack bellows out to front steering knuckles
  const tieRodGeom = new THREE.CylinderGeometry(0.0095, 0.0095, 1.0, 10)
  tieRodGeom.rotateX(Math.PI / 2)
  const tieEndGeom = new THREE.CylinderGeometry(0.015, 0.015, 0.026, 12)

  for (const corner of corners) {
    if (corner.signX <= 0) continue
    const s = corner.side
    const dzTie = 0.7 - 0.46
    const dyTie = WHEEL_RADIUS_M - 0.02 - 0.34
    const spanTie = Math.hypot(dzTie, dyTie)

    const tiePivot = new THREE.Group()
    tiePivot.position.set(0.02, 0, s * 0.46)
    tiePivot.rotation.x = s * Math.atan2(-dyTie, dzTie)
    tiePivot.rotation.y = s * -0.28

    const rodMesh = new THREE.Mesh(tieRodGeom, epsRackMat)
    rodMesh.scale.z = spanTie
    rodMesh.position.z = s * spanTie * 0.5
    tiePivot.add(rodMesh)

    const ballEnd = new THREE.Mesh(tieEndGeom, epsMotorMat)
    ballEnd.position.z = s * spanTie
    tiePivot.add(ballEnd)

    epsGroup.add(tiePivot)
    corner.baseTieRodSpan = spanTie
    corner.tieRodPivotGroup = tiePivot
  }

  // RHD Steering Column & 3-Spoke D-Cut Wheel inside cabin bulkhead
  const colStart = new THREE.Vector3(-0.02, 0.04, 0.35)
  const colEnd = new THREE.Vector3(-0.56, 0.56, 0.38)
  const colDir = new THREE.Vector3().subVectors(colEnd, colStart)
  const colGeom = new THREE.CylinderGeometry(0.017, 0.017, colDir.length(), 12)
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
  epsBinding.solidMaterials.push(epsRackMat, epsMotorMat, epsBootMat)
  registerPartGroup(
    epsBinding,
    epsGroup,
    new THREE.Vector3(0.14, 0.16, 0.0),
    'front_axle',
    0,
    0,
    BODY_SUBSYSTEM,
    'Rack-and-Pinion EPS & Tie Rods',
  )

  return {
    cageBinding,
    strutBinding,
    epsBinding,
    strutSpringMat,
    strutDynamicGroups,
    frontSubframe,
    rearSubframe,
    swayBarFront,
    swayBarRear,
    steeringRackGroup: epsGroup,
    steeringRackBody,
    corners,
  }
}
