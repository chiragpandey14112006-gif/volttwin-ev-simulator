import * as THREE from 'three'
import {
  createBumperContourGeometry,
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
 * Fastback Sedan: low-slung hood, long aerodynamic cabin, low 138mm ride height,
 * swept C-pillars, and active rear diffuser with aero strakes.
 */
export function buildFastbackSedanShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.fastback_sedan
  const frontAxle = 1.41
  const rearAxle = -1.41
  const archR = 0.41

  // Low-slung aerodynamic lower fuselage
  const lowerShape = new THREE.Shape()
  lowerShape.moveTo(-2.28, 0.195)
  lowerShape.lineTo(rearAxle - archR, 0.195)
  lowerShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.28, -0.28, true)
  lowerShape.lineTo(frontAxle - archR, 0.195)
  lowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.28, -0.28, true)
  lowerShape.lineTo(2.26, 0.19)
  lowerShape.lineTo(2.35, 0.44)
  lowerShape.lineTo(2.24, 0.66)
  lowerShape.lineTo(1.22, 0.87)
  lowerShape.lineTo(-1.92, 0.93)
  lowerShape.lineTo(-2.3, 0.91)
  lowerShape.lineTo(-2.34, 0.72)
  lowerShape.lineTo(-2.3, 0.44)
  lowerShape.closePath()

  const lowerGeom = new THREE.ExtrudeGeometry(lowerShape, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 22,
  })
  lowerGeom.translate(0, 0, -0.86)
  sculptBodyGeometry(lowerGeom, {
    halfWidth: 0.91,
    frontStart: 1.52,
    frontEnd: 2.36,
    frontTaper: 0.24,
    rearStart: -1.68,
    rearEnd: -2.35,
    rearTaper: 0.18,
    rockerY: 0.195,
    rockerTuck: 0.08,
    beltY: 0.88,
    creaseY: 0.66,
    creaseDepth: 0.038,
    haunchX: -1.41,
    haunchSpan: 0.72,
    haunchFlare: 0.065,
    hoodCrownXMin: 1.2,
    hoodCrownXMax: 2.24,
    hoodCrownLift: 0.022,
  })
  addLowerMesh(ctx, lowerGeom, palette.paintMat, 0x64748b, 0.44, 15)

  // Long aerodynamic teardrop lofted greenhouse
  const sedanRoofLoft = createSymmetricLoftGeometry([
    {
      x: 1.24,
      halfProfile: [
        [0.86, 0.0],
        [0.86, 0.78],
        [0.87, 0.75],
        [0.89, 0.44],
        [0.9, 0.0],
      ],
    },
    {
      x: 0.3,
      halfProfile: [
        [0.88, 0.0],
        [0.88, 0.77],
        [1.16, 0.68],
        [1.38, 0.52],
        [1.41, 0.0],
      ],
    },
    {
      x: -0.45,
      halfProfile: [
        [0.9, 0.0],
        [0.9, 0.78],
        [1.17, 0.68],
        [1.38, 0.51],
        [1.41, 0.0],
      ],
    },
    {
      x: -1.35,
      halfProfile: [
        [0.91, 0.0],
        [0.91, 0.78],
        [1.08, 0.66],
        [1.19, 0.5],
        [1.22, 0.0],
      ],
    },
    {
      x: -2.2,
      halfProfile: [
        [0.91, 0.0],
        [0.91, 0.72],
        [0.94, 0.64],
        [0.96, 0.44],
        [0.97, 0.0],
      ],
    },
  ])
  addUpperMesh(ctx, sedanRoofLoft, palette.glassMat, 0x94a3b8, 0.48, 16)

  // Sleek raked A, thin B, and long swept C pillars
  addPillarPair(ctx, [1.24, 0.87, 0.77], [0.3, 1.38, 0.52], 0.065, 0.032)
  addPillarPair(ctx, [-0.36, 0.9, 0.77], [-0.36, 1.38, 0.51], 0.075, 0.028)
  addPillarPair(ctx, [-2.16, 0.91, 0.72], [-1.3, 1.2, 0.5], 0.105, 0.034)

  // Flush sedan wheel arches
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.865,
    innerRadius: 0.405,
    outerRadius: 0.45,
    depthZ: 0.055,
    squared: false,
  })

  // Low front aero splitter & sculpted bumper
  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [2.16, 0.175],
        [2.38, 0.195],
        [2.38, 0.25],
        [2.24, 0.28],
        [2.12, 0.22],
      ],
      1.56,
      0.16,
    ),
    palette.claddingMat,
    0x38bdf8,
    0.35,
    18,
  )

  // Active rear diffuser + 4 vertical aero strake fins
  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [-2.08, 0.18],
        [-2.34, 0.24],
        [-2.35, 0.38],
        [-2.2, 0.4],
        [-2.04, 0.26],
      ],
      1.48,
      0.12,
    ),
    palette.claddingMat,
    0x475569,
    0.45,
    18,
  )
  for (const strakeZ of [-0.42, -0.15, 0.15, 0.42]) {
    const finShape = new THREE.Shape()
    finShape.moveTo(-2.08, 0.18)
    finShape.lineTo(-2.34, 0.165)
    finShape.lineTo(-2.32, 0.27)
    finShape.lineTo(-2.12, 0.28)
    finShape.closePath()
    const finGeom = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 1,
    })
    finGeom.translate(0, 0, strakeZ - 0.009)
    addLowerMesh(ctx, finGeom, palette.brightTrimMat, 0x94a3b8, 0.45, 22)
  }

  // Low-drag stalk mirrors
  addMirrorPair(ctx, 0.86, 0.91, 0.78, true)

  // Razor-thin L-blade front headlamps & wide rear aero light bars
  for (const side of [-1, 1]) {
    const frontBlade = createSweptLightBlade(
      [
        [2.22, 0.63, side * 0.44],
        [2.29, 0.62, side * 0.66],
        [2.18, 0.61, side * 0.78],
      ],
      0.013,
    )
    addLowerMesh(ctx, frontBlade, palette.drlMat, 0x38bdf8, 0.5, 24)

    const rearBlade = createSweptLightBlade(
      [
        [-2.24, 0.84, side * 0.74],
        [-2.31, 0.85, side * 0.48],
        [-2.33, 0.85, side * 0.16],
      ],
      0.015,
    )
    addLowerMesh(ctx, rearBlade, palette.tailMat, 0xef4444, 0.5, 24)
  }

  return finalizeArchetypeShell('fastback_sedan', props, ctx, 0.3, 0.62)
}
