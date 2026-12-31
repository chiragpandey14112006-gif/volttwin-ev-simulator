import * as THREE from 'three'
import {
  createBumperContourGeometry,
  createSweptLightBlade,
  sculptBodyGeometry,
} from '../geometryUtils'
import type { ShellMaterialPalette } from '../materials'
import { ARCHETYPE_DEFAULT_PROPORTIONS, type ShellBuildResult, WHEEL_RADIUS_M } from '../types'
import {
  addLowerMesh,
  addMirrorPair,
  addPillarPair,
  addUpperMesh,
  addWheelArchSet,
  createShellAssemblerContext,
  finalizeArchetypeShell,
} from './shared'

/**
 * Micro EV: tall narrow city footprint, short cab-forward bonnet,
 * vertical rear glass, and compact wheel track.
 */
export function buildMicroEvShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.micro_ev
  const frontAxle = 1.11
  const rearAxle = -1.11
  const archR = 0.385

  // Short, narrow, tall city micro-EV lower body
  const lowerShape = new THREE.Shape()
  lowerShape.moveTo(-1.54, 0.24)
  lowerShape.lineTo(rearAxle - archR, 0.24)
  lowerShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(frontAxle - archR, 0.24)
  lowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(1.56, 0.24)
  lowerShape.lineTo(1.66, 0.56)
  lowerShape.lineTo(1.58, 0.88)
  lowerShape.lineTo(1.12, 0.99)
  lowerShape.lineTo(-1.5, 1.01)
  lowerShape.lineTo(-1.58, 0.72)
  lowerShape.lineTo(-1.56, 0.42)
  lowerShape.closePath()

  const lowerGeom = new THREE.ExtrudeGeometry(lowerShape, {
    depth: 1.46,
    bevelEnabled: true,
    bevelThickness: 0.048,
    bevelSize: 0.036,
    bevelSegments: 3,
    curveSegments: 20,
  })
  lowerGeom.translate(0, 0, -0.73)
  sculptBodyGeometry(lowerGeom, {
    halfWidth: 0.78,
    frontStart: 1.16,
    frontEnd: 1.68,
    frontTaper: 0.11,
    rearStart: -1.16,
    rearEnd: -1.6,
    rearTaper: 0.08,
    rockerY: 0.24,
    rockerTuck: 0.06,
    beltY: 0.99,
    creaseY: 0.74,
    creaseDepth: 0.028,
    hoodCrownXMin: 1.12,
    hoodCrownXMax: 1.58,
    hoodCrownLift: 0.016,
  })
  addLowerMesh(ctx, lowerGeom, palette.paintMat, 0x64748b, 0.45, 15)

  // Tall upright cabin with vertical rear glass
  const upperShape = new THREE.Shape()
  upperShape.moveTo(1.1, 0.98)
  upperShape.lineTo(0.58, 1.57)
  upperShape.quadraticCurveTo(0.45, 1.62, 0.28, 1.62)
  upperShape.lineTo(-1.26, 1.61)
  upperShape.quadraticCurveTo(-1.38, 1.6, -1.42, 1.48)
  upperShape.lineTo(-1.52, 1.0)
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
    frontStart: 0.62,
    frontEnd: 1.12,
    frontTaper: 0.05,
    rearStart: -1.24,
    rearEnd: -1.54,
    rearTaper: 0.05,
    rockerY: 0.98,
    rockerTuck: 0.0,
    beltY: 0.99,
    creaseY: 0.99,
    creaseDepth: 0.0,
    tumblehomeTopY: 1.62,
    tumblehomeFactor: 0.12,
  })
  addUpperMesh(ctx, upperGeom, palette.glassMat, 0x94a3b8, 0.5, 15)

  // Tall upright A, B, and near-vertical C pillars
  addPillarPair(ctx, [1.08, 0.99, 0.65], [0.58, 1.58, 0.56], 0.064, 0.034)
  addPillarPair(ctx, [-0.14, 1.0, 0.65], [-0.14, 1.6, 0.56], 0.088, 0.032)
  addPillarPair(ctx, [-1.48, 1.01, 0.64], [-1.36, 1.56, 0.55], 0.105, 0.036)

  // Compact wheel track arches
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.725,
    innerRadius: 0.38,
    outerRadius: 0.435,
    depthZ: 0.065,
    squared: false,
  })

  // Tight city front & rear bumpers
  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [1.52, 0.23],
        [1.68, 0.25],
        [1.69, 0.42],
        [1.58, 0.48],
        [1.48, 0.3],
      ],
      1.32,
      0.08,
    ),
    palette.claddingMat,
    0x475569,
    0.4,
    18,
  )

  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [-1.46, 0.23],
        [-1.59, 0.26],
        [-1.6, 0.44],
        [-1.52, 0.48],
        [-1.42, 0.3],
      ],
      1.32,
      0.07,
    ),
    palette.claddingMat,
    0x475569,
    0.4,
    18,
  )

  // Compact city mirrors
  addMirrorPair(ctx, 0.78, 1.03, 0.67, true)

  // Wide pixel-bar front DRL across short bonnet + vertical C-pillar rear lamps
  const frontDrlBar = createSweptLightBlade(
    [
      [1.6, 0.87, -0.58],
      [1.63, 0.87, 0.0],
      [1.6, 0.87, 0.58],
    ],
    0.014,
  )
  addLowerMesh(ctx, frontDrlBar, palette.drlMat, 0x38bdf8, 0.5, 24)

  for (const side of [-1, 1]) {
    const tailColumn = createSweptLightBlade(
      [
        [-1.55, 0.92, side * 0.62],
        [-1.57, 0.74, side * 0.64],
        [-1.55, 0.58, side * 0.62],
      ],
      0.017,
    )
    addLowerMesh(ctx, tailColumn, palette.tailMat, 0xef4444, 0.5, 24)
  }

  return finalizeArchetypeShell('micro_ev', props, ctx)
}
