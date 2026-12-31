import * as THREE from 'three'
import {
  createBumperContourGeometry,
  createSpoilerGeometry,
  createSweptLightBlade,
  createSymmetricLoftGeometry,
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
 * Coupé SUV: sharply sloped fastback roofline, sculpted rear haunches,
 * integrated ducktail spoiler, and full-width rear light blade.
 */
export function buildCoupeSuvShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.coupe_suv
  const frontAxle = 1.36
  const rearAxle = -1.36
  const archR = 0.42

  // Athletic lower tub with muscular rear haunches and rising wedge beltline
  const lowerShape = new THREE.Shape()
  lowerShape.moveTo(-2.12, 0.25)
  lowerShape.lineTo(rearAxle - archR, 0.25)
  lowerShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(frontAxle - archR, 0.25)
  lowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(2.14, 0.24)
  lowerShape.lineTo(2.22, 0.5)
  lowerShape.lineTo(2.12, 0.78)
  lowerShape.lineTo(1.16, 0.96)
  lowerShape.lineTo(-1.82, 1.07)
  lowerShape.lineTo(-2.16, 1.11)
  lowerShape.lineTo(-2.22, 0.94)
  lowerShape.lineTo(-2.18, 0.52)
  lowerShape.closePath()

  const lowerGeom = new THREE.ExtrudeGeometry(lowerShape, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.045,
    bevelSegments: 3,
    curveSegments: 22,
  })
  lowerGeom.translate(0, 0, -0.86)
  sculptBodyGeometry(lowerGeom, {
    halfWidth: 0.92,
    frontStart: 1.48,
    frontEnd: 2.24,
    frontTaper: 0.22,
    rearStart: -1.62,
    rearEnd: -2.24,
    rearTaper: 0.16,
    rockerY: 0.24,
    rockerTuck: 0.09,
    beltY: 1.0,
    creaseY: 0.76,
    creaseDepth: 0.044,
    haunchX: -1.36,
    haunchSpan: 0.75,
    haunchFlare: 0.085,
    hoodCrownXMin: 1.14,
    hoodCrownXMax: 2.12,
    hoodCrownLift: 0.028,
  })
  addLowerMesh(ctx, lowerGeom, palette.paintMat, 0x64748b, 0.44, 15)

  // Sharply sloped lofted fastback roofline & greenhouse
  const coupeRoofLoft = createSymmetricLoftGeometry([
    {
      x: 1.14,
      halfProfile: [
        [0.95, 0.0],
        [0.95, 0.78],
        [0.96, 0.76],
        [0.98, 0.45],
        [0.99, 0.0],
      ],
    },
    {
      x: 0.35,
      halfProfile: [
        [0.98, 0.0],
        [0.98, 0.77],
        [1.28, 0.68],
        [1.54, 0.54],
        [1.57, 0.0],
      ],
    },
    {
      x: -0.35,
      halfProfile: [
        [1.0, 0.0],
        [1.0, 0.79],
        [1.3, 0.69],
        [1.52, 0.54],
        [1.55, 0.0],
      ],
    },
    {
      x: -1.25,
      halfProfile: [
        [1.03, 0.0],
        [1.03, 0.8],
        [1.22, 0.68],
        [1.34, 0.52],
        [1.36, 0.0],
      ],
    },
    {
      x: -2.08,
      halfProfile: [
        [1.06, 0.0],
        [1.06, 0.74],
        [1.09, 0.66],
        [1.12, 0.44],
        [1.13, 0.0],
      ],
    },
  ])
  addUpperMesh(ctx, coupeRoofLoft, palette.glassMat, 0x94a3b8, 0.48, 16)

  // Fastback A, B, and sharply raked C pillars
  addPillarPair(ctx, [1.14, 0.96, 0.77], [0.35, 1.54, 0.54], 0.068, 0.036)
  addPillarPair(ctx, [-0.24, 1.0, 0.78], [-0.24, 1.52, 0.54], 0.08, 0.032)
  addPillarPair(ctx, [-2.02, 1.06, 0.74], [-1.22, 1.35, 0.53], 0.115, 0.04)

  // Smooth sculpted round wheel-arch lips
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.87,
    innerRadius: 0.415,
    outerRadius: 0.47,
    depthZ: 0.07,
    squared: false,
  })

  // Integrated ducktail spoiler sculpted off rear deck
  addLowerMesh(
    ctx,
    createSpoilerGeometry(
      [
        [-1.96, 1.06],
        [-2.24, 1.15],
        [-2.26, 1.11],
        [-2.12, 1.02],
      ],
      1.32,
    ),
    palette.paintMat,
    0x64748b,
    0.5,
  )

  // Sport aero bumpers
  const frontBumper = createBumperContourGeometry(
    [
      [2.04, 0.22],
      [2.24, 0.25],
      [2.26, 0.42],
      [2.12, 0.5],
      [1.98, 0.3],
    ],
    1.52,
    0.15,
  )
  addLowerMesh(ctx, frontBumper, palette.claddingMat, 0x475569, 0.4, 18)

  const rearBumper = createBumperContourGeometry(
    [
      [-2.04, 0.24],
      [-2.22, 0.28],
      [-2.24, 0.46],
      [-2.1, 0.52],
      [-1.96, 0.32],
    ],
    1.56,
    0.14,
  )
  addLowerMesh(ctx, rearBumper, palette.claddingMat, 0x475569, 0.4, 18)

  // Aero mirrors
  addMirrorPair(ctx, 0.8, 1.01, 0.78, false)

  // Sleek front chevron DRL blades
  for (const side of [-1, 1]) {
    const frontBlade = createSweptLightBlade(
      [
        [2.08, 0.78, side * 0.44],
        [2.16, 0.77, side * 0.64],
        [2.05, 0.74, side * 0.78],
      ],
      0.015,
    )
    addLowerMesh(ctx, frontBlade, palette.drlMat, 0x38bdf8, 0.5, 24)
  }

  // Full-width rear light blade spanning across the rear haunches
  const rearLightBar = createSweptLightBlade(
    [
      [-2.14, 0.94, -0.78],
      [-2.21, 0.96, -0.45],
      [-2.23, 0.97, 0.0],
      [-2.21, 0.96, 0.45],
      [-2.14, 0.94, 0.78],
    ],
    0.018,
  )
  addLowerMesh(ctx, rearLightBar, palette.tailMat, 0xef4444, 0.55, 24)

  return finalizeArchetypeShell('coupe_suv', props, ctx)
}
