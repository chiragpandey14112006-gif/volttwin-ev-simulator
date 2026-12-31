import * as THREE from 'three'
import {
  createBumperContourGeometry,
  createSpoilerGeometry,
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
 * Hatchback: short rear overhang, steep tailgate, compact 2460mm wheelbase,
 * tight urban bumpers, and flush hatch spoiler.
 */
export function buildHatchbackShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.hatchback
  const frontAxle = 1.23
  const rearAxle = -1.23
  const archR = 0.405

  // Compact tub with tight rear overhang (-1.78m)
  const lowerShape = new THREE.Shape()
  lowerShape.moveTo(-1.74, 0.225)
  lowerShape.lineTo(rearAxle - archR, 0.225)
  lowerShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.24, -0.24, true)
  lowerShape.lineTo(frontAxle - archR, 0.225)
  lowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.24, -0.24, true)
  lowerShape.lineTo(1.84, 0.225)
  lowerShape.lineTo(1.92, 0.48)
  lowerShape.lineTo(1.82, 0.78)
  lowerShape.lineTo(0.98, 0.94)
  lowerShape.lineTo(-1.66, 0.97)
  lowerShape.lineTo(-1.8, 0.72)
  lowerShape.lineTo(-1.78, 0.44)
  lowerShape.closePath()

  const lowerGeom = new THREE.ExtrudeGeometry(lowerShape, {
    depth: 1.62,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.036,
    bevelSegments: 3,
    curveSegments: 20,
  })
  lowerGeom.translate(0, 0, -0.81)
  sculptBodyGeometry(lowerGeom, {
    halfWidth: 0.85,
    frontStart: 1.32,
    frontEnd: 1.94,
    frontTaper: 0.16,
    rearStart: -1.35,
    rearEnd: -1.82,
    rearTaper: 0.11,
    rockerY: 0.225,
    rockerTuck: 0.075,
    beltY: 0.95,
    creaseY: 0.72,
    creaseDepth: 0.032,
    hoodCrownXMin: 1.0,
    hoodCrownXMax: 1.84,
    hoodCrownLift: 0.02,
  })
  addLowerMesh(ctx, lowerGeom, palette.paintMat, 0x64748b, 0.45, 15)

  // Steep-tailgate hatchback greenhouse
  const upperShape = new THREE.Shape()
  upperShape.moveTo(0.96, 0.93)
  upperShape.lineTo(0.28, 1.48)
  upperShape.quadraticCurveTo(0.1, 1.52, -0.1, 1.52)
  upperShape.lineTo(-1.32, 1.5)
  upperShape.quadraticCurveTo(-1.46, 1.48, -1.52, 1.36)
  upperShape.lineTo(-1.7, 0.96)
  upperShape.closePath()

  const upperGeom = new THREE.ExtrudeGeometry(upperShape, {
    depth: 1.38,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.032,
    bevelSegments: 2,
    curveSegments: 18,
  })
  upperGeom.translate(0, 0, -0.69)
  sculptBodyGeometry(upperGeom, {
    halfWidth: 0.72,
    frontStart: 0.48,
    frontEnd: 1.0,
    frontTaper: 0.07,
    rearStart: -1.32,
    rearEnd: -1.72,
    rearTaper: 0.08,
    rockerY: 0.93,
    rockerTuck: 0.0,
    beltY: 0.95,
    creaseY: 0.95,
    creaseDepth: 0.0,
    tumblehomeTopY: 1.52,
    tumblehomeFactor: 0.15,
  })
  addUpperMesh(ctx, upperGeom, palette.glassMat, 0x94a3b8, 0.5, 15)

  // A, B, and steep wraparound C pillars
  addPillarPair(ctx, [0.96, 0.94, 0.71], [0.28, 1.49, 0.58], 0.068, 0.035)
  addPillarPair(ctx, [-0.3, 0.95, 0.71], [-0.3, 1.5, 0.58], 0.085, 0.032)
  addPillarPair(ctx, [-1.66, 0.97, 0.69], [-1.42, 1.46, 0.57], 0.145, 0.04)

  // Clean urban rounded wheel arches
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.815,
    innerRadius: 0.4,
    outerRadius: 0.45,
    depthZ: 0.06,
    squared: false,
  })

  // Tight urban front & rear bumpers
  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [1.76, 0.21],
        [1.92, 0.24],
        [1.94, 0.4],
        [1.82, 0.46],
        [1.72, 0.28],
      ],
      1.46,
      0.1,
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
        [-1.68, 0.22],
        [-1.81, 0.25],
        [-1.82, 0.42],
        [-1.72, 0.46],
        [-1.64, 0.28],
      ],
      1.48,
      0.08,
    ),
    palette.claddingMat,
    0x475569,
    0.4,
    18,
  )

  // Flush roof-edge hatch spoiler
  addUpperMesh(
    ctx,
    createSpoilerGeometry(
      [
        [-1.36, 1.49],
        [-1.64, 1.51],
        [-1.66, 1.46],
        [-1.44, 1.44],
      ],
      1.16,
    ),
    palette.paintMat,
    0x64748b,
    0.48,
  )

  // Compact wing mirrors
  addMirrorPair(ctx, 0.68, 0.99, 0.74, true)

  // C-bracket headlamps & vertical hatch corner taillights
  for (const side of [-1, 1]) {
    const headlamp = createSweptLightBlade(
      [
        [1.82, 0.76, side * 0.44],
        [1.87, 0.74, side * 0.64],
        [1.79, 0.65, side * 0.71],
      ],
      0.015,
    )
    addLowerMesh(ctx, headlamp, palette.drlMat, 0x38bdf8, 0.5, 24)

    const tailLamp = createSweptLightBlade(
      [
        [-1.73, 0.98, side * 0.66],
        [-1.77, 0.86, side * 0.72],
        [-1.76, 0.72, side * 0.7],
      ],
      0.017,
    )
    addLowerMesh(ctx, tailLamp, palette.tailMat, 0xef4444, 0.5, 24)
  }

  return finalizeArchetypeShell('hatchback', props, ctx)
}
