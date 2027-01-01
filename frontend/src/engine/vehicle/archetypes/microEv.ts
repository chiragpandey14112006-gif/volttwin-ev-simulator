import * as THREE from 'three'
import {
  createBumperContourGeometry,
  createChamferedPanelGeometry,
  createSweptLightBlade,
  sculptBodyGeometry,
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
 * Micro EV: tall-boy urban proportions, ultra-short stubby hood, upright panoramic windshield,
 * compact wheel track, flat vertical tailgate, and minimal bumper overhangs.
 */
export function buildMicroEvShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.micro_ev
  const frontAxle = 1.11
  const rearAxle = -1.11
  const archR = 0.385

  // Short, narrow, tall-boy city micro-EV lower body with flat vertical tail & stubby hood
  const lowerShape = new THREE.Shape()
  lowerShape.moveTo(-1.53, 0.24)
  lowerShape.lineTo(rearAxle - archR, 0.24)
  lowerShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(frontAxle - archR, 0.24)
  lowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(1.54, 0.24)
  lowerShape.lineTo(1.63, 0.56)
  lowerShape.lineTo(1.57, 0.87)
  lowerShape.lineTo(1.14, 1.0)
  lowerShape.lineTo(-1.5, 1.02)
  lowerShape.lineTo(-1.55, 0.72)
  lowerShape.lineTo(-1.54, 0.42)
  lowerShape.closePath()

  const lowerGeom = new THREE.ExtrudeGeometry(lowerShape, {
    depth: 1.44,
    bevelEnabled: true,
    bevelThickness: 0.048,
    bevelSize: 0.036,
    bevelSegments: 3,
    curveSegments: 20,
  })
  lowerGeom.translate(0, 0, -0.72)
  sculptBodyGeometry(lowerGeom, {
    halfWidth: 0.77,
    frontStart: 1.16,
    frontEnd: 1.65,
    frontTaper: 0.1,
    rearStart: -1.16,
    rearEnd: -1.56,
    rearTaper: 0.06,
    rockerY: 0.24,
    rockerTuck: 0.055,
    beltY: 1.0,
    creaseY: 0.74,
    creaseDepth: 0.028,
    hoodCrownXMin: 1.14,
    hoodCrownXMax: 1.56,
    hoodCrownLift: 0.015,
  })
  addLowerMesh(ctx, lowerGeom, palette.paintMat, 0x526074, 0.4, 15)

  // Tall-boy upright greenhouse with panoramic upright windshield and flat vertical tailgate
  const upperShape = new THREE.Shape()
  upperShape.moveTo(1.12, 0.99)
  upperShape.lineTo(0.66, 1.6)
  upperShape.quadraticCurveTo(0.54, 1.64, 0.36, 1.64)
  upperShape.lineTo(-1.32, 1.63)
  upperShape.quadraticCurveTo(-1.42, 1.62, -1.44, 1.5)
  upperShape.lineTo(-1.51, 1.01)
  upperShape.closePath()

  const upperGeom = new THREE.ExtrudeGeometry(upperShape, {
    depth: 1.28,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.032,
    bevelSegments: 2,
    curveSegments: 18,
  })
  upperGeom.translate(0, 0, -0.64)
  sculptBodyGeometry(upperGeom, {
    halfWidth: 0.68,
    frontStart: 0.68,
    frontEnd: 1.14,
    frontTaper: 0.05,
    rearStart: -1.32,
    rearEnd: -1.53,
    rearTaper: 0.04,
    rockerY: 0.99,
    rockerTuck: 0.0,
    beltY: 1.0,
    creaseY: 1.0,
    creaseDepth: 0.0,
    tumblehomeTopY: 1.64,
    tumblehomeFactor: 0.11,
  })
  addUpperMesh(ctx, upperGeom, palette.glassMat, 0x738296, 0.44, 15)

  // Tall upright A, B, and near-vertical C pillars
  addPillarPair(ctx, [1.1, 1.0, 0.65], [0.66, 1.6, 0.57], 0.062, 0.034)
  addPillarPair(ctx, [-0.14, 1.01, 0.65], [-0.14, 1.62, 0.57], 0.088, 0.032)
  addPillarPair(ctx, [-1.49, 1.02, 0.64], [-1.41, 1.58, 0.56], 0.1, 0.036)

  // Compact wheel track arches + recessed wheel wells
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.725,
    innerRadius: 0.38,
    outerRadius: 0.435,
    depthZ: 0.065,
    squared: false,
  })

  // Minimal city front & rear bumper overhangs
  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [1.5, 0.23],
        [1.64, 0.25],
        [1.65, 0.42],
        [1.55, 0.47],
        [1.47, 0.3],
      ],
      1.3,
      0.07,
    ),
    palette.claddingMat,
    0x475569,
    0.36,
    18,
  )

  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [-1.44, 0.23],
        [-1.56, 0.26],
        [-1.57, 0.44],
        [-1.49, 0.48],
        [-1.4, 0.3],
      ],
      1.3,
      0.06,
    ),
    palette.claddingMat,
    0x475569,
    0.36,
    18,
  )

  // Flat vertical tailgate latch garnish, shut lines, compact mirrors, flush handles, and wiper
  const tailgateGarnish = createChamferedPanelGeometry(0.03, 0.04, 0.38, 0.005, 0.008)
  tailgateGarnish.translate(-1.545, 0.92, 0)
  addLowerMesh(ctx, tailgateGarnish, palette.claddingMat, 0x334155, 0.3, 22)

  addMirrorPair(ctx, 0.82, 1.04, 0.67, true)
  addDoorHandlePair(ctx, { xPositions: [0.16], y: 0.9, bodyHalfZ: 0.75, recessed: true })
  addWiperPair(ctx, {
    baseX: 1.13,
    baseY: 1.01,
    zOffsets: [-0.28, 0.1],
    armLength: 0.22,
    bladeLength: 0.36,
  })
  addPanelShutLines(
    ctx,
    [
      [
        [0.64, 0.34, 0.74],
        [0.68, 0.99, 0.72],
      ],
      [
        [0.64, 0.34, -0.74],
        [0.68, 0.99, -0.72],
      ],
      [
        [-1.53, 1.01, -0.58],
        [-1.53, 0.48, -0.58],
        [-1.53, 0.48, 0.58],
        [-1.53, 1.01, 0.58],
      ],
    ],
    0.003,
  )

  // Wide pixel-bar front DRL across short stubby hood + compact city headlamps + vertical C-pillar rear lamps
  const frontDrlBar = createSweptLightBlade(
    [
      [1.58, 0.86, -0.56],
      [1.61, 0.86, 0.0],
      [1.58, 0.86, 0.56],
    ],
    0.014,
  )
  addLowerMesh(ctx, frontDrlBar, palette.drlMat, 0xdbeafe, 0.4, 24)

  addMultiElementLampPair(ctx, {
    kind: 'headlamp',
    x: 1.59,
    y: 0.66,
    halfWidthZ: 0.66,
    width: 0.16,
    height: 0.072,
    projectorCount: 2,
  })

  for (const side of [-1, 1]) {
    const tailColumn = createSweptLightBlade(
      [
        [-1.53, 0.94, side * 0.62],
        [-1.55, 0.76, side * 0.64],
        [-1.53, 0.58, side * 0.62],
      ],
      0.017,
    )
    addLowerMesh(ctx, tailColumn, palette.tailMat, 0xdc2626, 0.45, 24)
  }

  return finalizeArchetypeShell('micro_ev', props, ctx)
}
