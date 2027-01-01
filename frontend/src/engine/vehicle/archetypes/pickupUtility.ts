import * as THREE from 'three'
import {
  createBumperContourGeometry,
  createChamferedPanelGeometry,
  createInstancedGeometryMesh,
  createSweptLightBlade,
  sculptBodyGeometry,
  type InstanceTransform,
} from '../geometryUtils'
import type { ShellMaterialPalette } from '../materials'
import { ARCHETYPE_DEFAULT_PROPORTIONS, type ShellBuildResult, WHEEL_RADIUS_M } from '../types'
import {
  addDoorHandlePair,
  addLowerMesh,
  addMirrorPair,
  addMultiElementLampPair,
  addPanelShutLines,
  addPillarPair,
  addUpperMesh,
  addWheelArchSet,
  addWiperPair,
  createShellAssemblerContext,
  finalizeArchetypeShell,
} from './shared'

/**
 * Pickup Utility: true two-box crew cab + separate open cargo bed with bed-liner ribs,
 * tailgate seams, heavy-duty step bumper, side running boards, tow hooks,
 * high-clearance approach/departure skid plates, and utility roll bar.
 */
export function buildPickupUtilityShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.pickup_utility
  const frontAxle = 1.52
  const rearAxle = -1.52
  const archR = 0.445

  // 1. Separate Front Crew Cab Lower Body (x = -0.26 to +2.47)
  const cabLowerShape = new THREE.Shape()
  cabLowerShape.moveTo(-0.26, 0.31)
  cabLowerShape.lineTo(frontAxle - archR, 0.31)
  cabLowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.14, -0.14, true)
  cabLowerShape.lineTo(2.38, 0.31)
  cabLowerShape.lineTo(2.47, 0.62)
  cabLowerShape.lineTo(2.42, 1.04)
  cabLowerShape.lineTo(1.36, 1.1)
  cabLowerShape.lineTo(-0.26, 1.1)
  cabLowerShape.closePath()

  const cabLowerGeom = new THREE.ExtrudeGeometry(cabLowerShape, {
    depth: 1.76,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 20,
  })
  cabLowerGeom.translate(0, 0, -0.88)
  sculptBodyGeometry(cabLowerGeom, {
    halfWidth: 0.92,
    frontStart: 1.76,
    frontEnd: 2.48,
    frontTaper: 0.11,
    rearStart: -0.26,
    rearEnd: -0.26,
    rearTaper: 0.0,
    rockerY: 0.31,
    rockerTuck: 0.06,
    beltY: 1.09,
    creaseY: 0.84,
    creaseDepth: 0.038,
    hoodCrownXMin: 1.38,
    hoodCrownXMax: 2.4,
    hoodCrownLift: 0.025,
  })
  addLowerMesh(ctx, cabLowerGeom, palette.paintMat, 0x526074, 0.4, 16)

  // 2. Separate Crew Cab Greenhouse (x = -0.30 to +1.32)
  const cabUpperShape = new THREE.Shape()
  cabUpperShape.moveTo(1.32, 1.08)
  cabUpperShape.lineTo(0.74, 1.74)
  cabUpperShape.quadraticCurveTo(0.62, 1.78, 0.44, 1.78)
  cabUpperShape.lineTo(-0.16, 1.78)
  cabUpperShape.quadraticCurveTo(-0.26, 1.76, -0.28, 1.66)
  cabUpperShape.lineTo(-0.3, 1.09)
  cabUpperShape.closePath()

  const cabUpperGeom = new THREE.ExtrudeGeometry(cabUpperShape, {
    depth: 1.54,
    bevelEnabled: true,
    bevelThickness: 0.042,
    bevelSize: 0.032,
    bevelSegments: 2,
    curveSegments: 16,
  })
  cabUpperGeom.translate(0, 0, -0.77)
  sculptBodyGeometry(cabUpperGeom, {
    halfWidth: 0.81,
    frontStart: 0.76,
    frontEnd: 1.34,
    frontTaper: 0.06,
    rearStart: -0.22,
    rearEnd: -0.32,
    rearTaper: 0.03,
    rockerY: 1.08,
    rockerTuck: 0.0,
    beltY: 1.09,
    creaseY: 1.09,
    creaseDepth: 0.0,
    tumblehomeTopY: 1.78,
    tumblehomeFactor: 0.13,
  })
  addUpperMesh(ctx, cabUpperGeom, palette.glassMat, 0x738296, 0.44, 15)

  // Crew cab A, B, and upright rear C pillars
  addPillarPair(ctx, [1.3, 1.09, 0.78], [0.74, 1.75, 0.68], 0.078, 0.042)
  addPillarPair(ctx, [0.36, 1.1, 0.78], [0.36, 1.76, 0.68], 0.095, 0.038)
  addPillarPair(ctx, [-0.28, 1.1, 0.77], [-0.24, 1.74, 0.67], 0.115, 0.042)

  // 3. Separate Rear Open Cargo Bed (left/right walls + bed floor + liner ribs + bulkhead + tailgate)
  const bedWallShape = new THREE.Shape()
  bedWallShape.moveTo(-2.44, 0.36)
  bedWallShape.lineTo(rearAxle - archR, 0.36)
  bedWallShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.08, -0.08, true)
  bedWallShape.lineTo(-0.38, 0.36)
  bedWallShape.lineTo(-0.38, 1.11)
  bedWallShape.lineTo(-2.46, 1.12)
  bedWallShape.lineTo(-2.46, 0.56)
  bedWallShape.closePath()

  for (const side of [-1, 1]) {
    const wallGeom = new THREE.ExtrudeGeometry(bedWallShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.02,
      bevelSegments: 2,
      curveSegments: 18,
    })
    wallGeom.translate(0, 0, side > 0 ? 0.72 : -0.88)
    addLowerMesh(ctx, wallGeom, palette.paintMat, 0x526074, 0.42, 16)

    // Exposed heavy C-channel ladder frame rail visible under cab/bed gap & overhangs
    const railShape = new THREE.Shape()
    railShape.moveTo(-2.28, 0.245)
    railShape.lineTo(2.2, 0.245)
    railShape.lineTo(2.25, 0.345)
    railShape.lineTo(-2.26, 0.355)
    railShape.closePath()
    const frameRailGeom = new THREE.ExtrudeGeometry(railShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 1,
    })
    frameRailGeom.translate(0, 0, side * 0.48 - 0.0375)
    addLowerMesh(ctx, frameRailGeom, palette.claddingMat, 0x475569, 0.38, 22)

    // Heavy-duty side running boards along crew cab rockers
    const runningBoard = createChamferedPanelGeometry(1.42, 0.042, 0.14, 0.008, 0.01)
    runningBoard.translate(0.46, 0.265, side * 0.94)
    addLowerMesh(ctx, runningBoard, palette.claddingMat, 0x475569, 0.35, 20)

    const runningBoardTrim = createChamferedPanelGeometry(1.38, 0.016, 0.03, 0.003, 0.004)
    runningBoardTrim.translate(0.46, 0.27, side * 1.0)
    addLowerMesh(ctx, runningBoardTrim, palette.brightTrimMat, 0x94a3b8, 0.35, 22)

    // Tubular utility bed side rails + rear roll bar uprights
    const bedRailGeom = new THREE.CylinderGeometry(0.02, 0.02, 1.98, 10)
    bedRailGeom.rotateZ(Math.PI / 2)
    bedRailGeom.translate(-1.42, 1.17, side * 0.8)
    addLowerMesh(ctx, bedRailGeom, palette.brightTrimMat, 0x94a3b8, 0.4, 22)

    // Utility Roll Bar main hoop leg + rear diagonal brace
    const hoopLegGeom = new THREE.CylinderGeometry(0.028, 0.028, 0.64, 12)
    hoopLegGeom.translate(-0.46, 1.43, side * 0.72)
    addLowerMesh(ctx, hoopLegGeom, palette.claddingMat, 0x475569, 0.38, 22)

    const braceLen = 0.74
    const braceGeom = new THREE.CylinderGeometry(0.024, 0.024, braceLen, 10)
    braceGeom.rotateZ(0.76)
    braceGeom.translate(-0.71, 1.42, side * 0.72)
    addLowerMesh(ctx, braceGeom, palette.claddingMat, 0x475569, 0.36, 22)
  }

  // Utility Roll Bar top crossbar & cab-guard light pod
  const rollCrossbar = new THREE.CylinderGeometry(0.028, 0.028, 1.44, 12)
  rollCrossbar.rotateX(Math.PI / 2)
  rollCrossbar.translate(-0.46, 1.75, 0)
  addLowerMesh(ctx, rollCrossbar, palette.claddingMat, 0x475569, 0.4, 22)

  const rollLightPod = createChamferedPanelGeometry(0.08, 0.048, 0.66, 0.008, 0.01)
  rollLightPod.translate(-0.42, 1.79, 0)
  addLowerMesh(ctx, rollLightPod, palette.brightTrimMat, 0x94a3b8, 0.38, 22)

  // Sculpted bed floor liner + instanced longitudinal bed-liner ribs
  const bedFloorShape = new THREE.Shape()
  bedFloorShape.moveTo(-2.4, 0.61)
  bedFloorShape.lineTo(-0.4, 0.61)
  bedFloorShape.lineTo(-0.4, 0.665)
  bedFloorShape.lineTo(-2.4, 0.665)
  bedFloorShape.closePath()
  const bedFloorGeom = new THREE.ExtrudeGeometry(bedFloorShape, {
    depth: 1.44,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 1,
  })
  bedFloorGeom.translate(0, 0, -0.72)
  addLowerMesh(ctx, bedFloorGeom, palette.claddingMat, 0x475569, 0.38, 20)

  const ribGeom = new THREE.BoxGeometry(1.9, 0.016, 0.032)
  const ribTransforms: InstanceTransform[] = []
  for (let i = -5; i <= 5; i++) {
    ribTransforms.push({ position: [-1.4, 0.674, i * 0.115] })
  }
  const ribsMesh = createInstancedGeometryMesh(ribGeom, palette.claddingMat, ribTransforms)
  ribsMesh.userData.shellLayer = 'lower'
  ctx.lowerGroup.add(ribsMesh)

  const bulkheadShape = new THREE.Shape()
  bulkheadShape.moveTo(-0.46, 0.64)
  bulkheadShape.lineTo(-0.38, 0.64)
  bulkheadShape.lineTo(-0.38, 1.11)
  bulkheadShape.lineTo(-0.46, 1.11)
  bulkheadShape.closePath()
  const bulkheadGeom = new THREE.ExtrudeGeometry(bulkheadShape, {
    depth: 1.44,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 1,
  })
  bulkheadGeom.translate(0, 0, -0.72)
  addLowerMesh(ctx, bulkheadGeom, palette.claddingMat, 0x475569, 0.38, 20)

  // Hinged rear tailgate + tailgate handle + recessed tailgate seams
  const tailgateShape = new THREE.Shape()
  tailgateShape.moveTo(-2.46, 0.63)
  tailgateShape.lineTo(-2.37, 0.63)
  tailgateShape.lineTo(-2.37, 1.12)
  tailgateShape.lineTo(-2.47, 1.12)
  tailgateShape.lineTo(-2.48, 0.85)
  tailgateShape.closePath()
  const tailgateGeom = new THREE.ExtrudeGeometry(tailgateShape, {
    depth: 1.48,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 2,
  })
  tailgateGeom.translate(0, 0, -0.74)
  addLowerMesh(ctx, tailgateGeom, palette.paintMat, 0x526074, 0.44, 18)

  const tailgateLatch = createChamferedPanelGeometry(0.036, 0.048, 0.22, 0.006, 0.008)
  tailgateLatch.translate(-2.485, 1.01, 0)
  addLowerMesh(ctx, tailgateLatch, palette.claddingMat, 0x475569, 0.35, 22)

  addPanelShutLines(
    ctx,
    [
      [
        [-2.47, 1.11, -0.735],
        [-2.47, 0.64, -0.735],
        [-2.47, 0.64, 0.735],
        [-2.47, 1.11, 0.735],
      ],
      [
        [1.14, 0.42, 0.88],
        [1.16, 1.09, 0.86],
      ],
      [
        [1.14, 0.42, -0.88],
        [1.16, 1.09, -0.86],
      ],
      [
        [0.36, 0.42, 0.89],
        [0.36, 1.09, 0.87],
      ],
      [
        [0.36, 0.42, -0.89],
        [0.36, 1.09, -0.87],
      ],
    ],
    0.0035,
  )

  // Rugged squared wheel-arch flares + recessed wheel wells
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.89,
    innerRadius: 0.44,
    outerRadius: 0.535,
    depthZ: 0.11,
    squared: true,
  })

  // Heavy front bumper + high-clearance approach skid plate
  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [2.3, 0.31],
        [2.51, 0.34],
        [2.53, 0.55],
        [2.37, 0.6],
        [2.26, 0.38],
      ],
      1.68,
      0.08,
    ),
    palette.claddingMat,
    0x475569,
    0.4,
    18,
  )

  const frontSkidGeom = createBumperContourGeometry(
    [
      [2.12, 0.22],
      [2.5, 0.32],
      [2.49, 0.4],
      [2.1, 0.3],
    ],
    1.08,
    0.04,
  )
  addLowerMesh(ctx, frontSkidGeom, palette.brightTrimMat, 0x94a3b8, 0.45, 18)

  // Heavy-duty rear step bumper + center step plate + departure skid plate
  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [-2.28, 0.34],
        [-2.52, 0.36],
        [-2.53, 0.56],
        [-2.35, 0.61],
        [-2.24, 0.4],
      ],
      1.68,
      0.06,
    ),
    palette.claddingMat,
    0x475569,
    0.4,
    18,
  )

  const rearStepTread = createChamferedPanelGeometry(0.14, 0.025, 0.72, 0.005, 0.006)
  rearStepTread.translate(-2.45, 0.565, 0)
  addLowerMesh(ctx, rearStepTread, palette.brightTrimMat, 0x94a3b8, 0.4, 22)

  const rearDepartureSkid = createBumperContourGeometry(
    [
      [-2.16, 0.27],
      [-2.48, 0.34],
      [-2.47, 0.4],
      [-2.15, 0.33],
    ],
    1.02,
    0.04,
  )
  addLowerMesh(ctx, rearDepartureSkid, palette.brightTrimMat, 0x94a3b8, 0.44, 18)

  // Large utility tow mirrors, door handles, and wipers
  addMirrorPair(ctx, 1.02, 1.15, 0.84, false)
  addDoorHandlePair(ctx, { xPositions: [0.64, -0.02], y: 0.96, bodyHalfZ: 0.91, recessed: true })
  addWiperPair(ctx, { baseX: 1.32, baseY: 1.11 })

  // Front grille light bar, multi-element headlamps, recovery tow hooks & vertical taillight columns
  const frontGrilleBar = createSweptLightBlade(
    [
      [2.44, 0.92, -0.68],
      [2.48, 0.92, 0.0],
      [2.44, 0.92, 0.68],
    ],
    0.02,
  )
  addLowerMesh(ctx, frontGrilleBar, palette.drlMat, 0xdbeafe, 0.4, 24)

  addMultiElementLampPair(ctx, {
    kind: 'headlamp',
    x: 2.44,
    y: 0.78,
    halfWidthZ: 0.78,
    width: 0.2,
    height: 0.09,
    projectorCount: 2,
  })

  for (const side of [-1, 1]) {
    const towHookGeom = new THREE.TorusGeometry(0.032, 0.011, 8, 16, Math.PI * 1.4)
    towHookGeom.rotateX(Math.PI / 2)
    towHookGeom.translate(2.51, 0.35, side * 0.42)
    addLowerMesh(ctx, towHookGeom, palette.amberLampMat, 0xd99026, 0.42, 22)

    const rearTowLoop = new THREE.TorusGeometry(0.028, 0.01, 8, 14, Math.PI * 1.3)
    rearTowLoop.rotateX(Math.PI / 2)
    rearTowLoop.rotateZ(Math.PI)
    rearTowLoop.translate(-2.51, 0.36, side * 0.44)
    addLowerMesh(ctx, rearTowLoop, palette.amberLampMat, 0xd99026, 0.4, 22)

    const tailCol = createSweptLightBlade(
      [
        [-2.47, 1.05, side * 0.78],
        [-2.49, 0.86, side * 0.79],
        [-2.47, 0.66, side * 0.78],
      ],
      0.02,
    )
    addLowerMesh(ctx, tailCol, palette.tailMat, 0xdc2626, 0.45, 24)
  }

  return finalizeArchetypeShell('pickup_utility', props, ctx, 0.36, 0.74)
}
