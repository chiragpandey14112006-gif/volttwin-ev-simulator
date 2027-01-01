import * as THREE from 'three'
import {
  createBumperContourGeometry,
  createChamferedPanelGeometry,
  createSweptLightBlade,
  createSymmetricLoftGeometry,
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
 * Fastback Sedan: low-drag wedge nose, long wheelbase, sleek three-box fastback greenhouse,
 * sharp shoulder character line, flush door handles, and ribbed rear aero diffuser.
 */
export function buildFastbackSedanShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.fastback_sedan
  const frontAxle = 1.41
  const rearAxle = -1.41
  const archR = 0.41

  // Low-slung aerodynamic wedge lower fuselage with three-box rear deck step
  const lowerShape = new THREE.Shape()
  lowerShape.moveTo(-2.28, 0.195)
  lowerShape.lineTo(rearAxle - archR, 0.195)
  lowerShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.28, -0.28, true)
  lowerShape.lineTo(frontAxle - archR, 0.195)
  lowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.28, -0.28, true)
  lowerShape.lineTo(2.26, 0.19)
  lowerShape.lineTo(2.38, 0.4)
  lowerShape.lineTo(2.28, 0.62)
  lowerShape.lineTo(1.24, 0.87)
  lowerShape.lineTo(-1.86, 0.93)
  lowerShape.lineTo(-2.14, 0.94)
  lowerShape.lineTo(-2.32, 0.9)
  lowerShape.lineTo(-2.35, 0.72)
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
    frontStart: 1.5,
    frontEnd: 2.38,
    frontTaper: 0.26,
    rearStart: -1.66,
    rearEnd: -2.35,
    rearTaper: 0.19,
    rockerY: 0.195,
    rockerTuck: 0.085,
    beltY: 0.89,
    creaseY: 0.68,
    creaseDepth: 0.048,
    haunchX: -1.41,
    haunchSpan: 0.74,
    haunchFlare: 0.068,
    hoodCrownXMin: 1.24,
    hoodCrownXMax: 2.26,
    hoodCrownLift: 0.024,
  })
  addLowerMesh(ctx, lowerGeom, palette.paintMat, 0x526074, 0.4, 15)

  // Long aerodynamic sleek three-box fastback greenhouse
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
      x: 0.28,
      halfProfile: [
        [0.88, 0.0],
        [0.88, 0.77],
        [1.16, 0.68],
        [1.38, 0.52],
        [1.41, 0.0],
      ],
    },
    {
      x: -0.48,
      halfProfile: [
        [0.9, 0.0],
        [0.9, 0.78],
        [1.17, 0.68],
        [1.37, 0.51],
        [1.4, 0.0],
      ],
    },
    {
      x: -1.35,
      halfProfile: [
        [0.91, 0.0],
        [0.91, 0.78],
        [1.08, 0.66],
        [1.18, 0.5],
        [1.21, 0.0],
      ],
    },
    {
      x: -2.02,
      halfProfile: [
        [0.92, 0.0],
        [0.92, 0.73],
        [0.95, 0.64],
        [0.97, 0.44],
        [0.98, 0.0],
      ],
    },
  ])
  addUpperMesh(ctx, sedanRoofLoft, palette.glassMat, 0x738296, 0.44, 16)

  // Sleek raked A, thin B, and long swept C pillars
  addPillarPair(ctx, [1.24, 0.87, 0.77], [0.28, 1.38, 0.52], 0.065, 0.032)
  addPillarPair(ctx, [-0.36, 0.9, 0.77], [-0.36, 1.38, 0.51], 0.072, 0.028)
  addPillarPair(ctx, [-2.0, 0.92, 0.73], [-1.28, 1.2, 0.5], 0.1, 0.034)

  // Flush sedan wheel arches + recessed wheel wells
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.865,
    innerRadius: 0.405,
    outerRadius: 0.452,
    depthZ: 0.055,
    squared: false,
  })

  // Low-drag wedge front aero splitter & lower intake valence
  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [2.16, 0.17],
        [2.41, 0.185],
        [2.4, 0.24],
        [2.26, 0.27],
        [2.12, 0.21],
      ],
      1.54,
      0.17,
    ),
    palette.claddingMat,
    0x475569,
    0.34,
    18,
  )

  const splitterLip = createBumperContourGeometry(
    [
      [2.22, 0.165],
      [2.43, 0.175],
      [2.42, 0.205],
      [2.2, 0.195],
    ],
    1.48,
    0.16,
  )
  addLowerMesh(ctx, splitterLip, palette.brightTrimMat, 0x94a3b8, 0.38, 20)

  // Ribbed rear aero diffuser + 6 vertical strake fins
  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [-2.08, 0.18],
        [-2.35, 0.23],
        [-2.36, 0.37],
        [-2.2, 0.39],
        [-2.04, 0.25],
      ],
      1.48,
      0.12,
    ),
    palette.claddingMat,
    0x475569,
    0.38,
    18,
  )
  for (const strakeZ of [-0.52, -0.31, -0.1, 0.1, 0.31, 0.52]) {
    const finShape = new THREE.Shape()
    finShape.moveTo(-2.08, 0.18)
    finShape.lineTo(-2.35, 0.16)
    finShape.lineTo(-2.33, 0.265)
    finShape.lineTo(-2.12, 0.275)
    finShape.closePath()
    const finGeom = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 1,
    })
    finGeom.translate(0, 0, strakeZ - 0.008)
    addLowerMesh(ctx, finGeom, palette.brightTrimMat, 0x94a3b8, 0.4, 22)
  }

  // Sharp shoulder character accent line + door shut lines + flush door handles + wipers
  addPanelShutLines(
    ctx,
    [
      [
        [1.96, 0.67, 0.84],
        [0.8, 0.72, 0.89],
        [-1.82, 0.76, 0.87],
      ],
      [
        [1.96, 0.67, -0.84],
        [0.8, 0.72, -0.89],
        [-1.82, 0.76, -0.87],
      ],
      [
        [0.92, 0.32, 0.88],
        [0.96, 0.87, 0.86],
      ],
      [
        [0.92, 0.32, -0.88],
        [0.96, 0.87, -0.86],
      ],
      [
        [-0.28, 0.32, 0.89],
        [-0.28, 0.89, 0.87],
      ],
      [
        [-0.28, 0.32, -0.89],
        [-0.28, 0.89, -0.87],
      ],
    ],
    0.003,
  )
  addDoorHandlePair(ctx, { xPositions: [0.42, -0.62], y: 0.78, bodyHalfZ: 0.89, recessed: false })
  addMirrorPair(ctx, 0.86, 0.91, 0.78, true)
  addWiperPair(ctx, { baseX: 1.24, baseY: 0.89 })

  // Subtle integrated rear decklip trim
  const deckLip = createChamferedPanelGeometry(0.065, 0.022, 1.26, 0.005, 0.008)
  deckLip.translate(-2.31, 0.915, 0)
  addLowerMesh(ctx, deckLip, palette.paintMat, 0x526074, 0.36, 20)

  // Multi-element razor headlamps & rear aero light bars
  addMultiElementLampPair(ctx, {
    kind: 'headlamp',
    x: 2.24,
    y: 0.6,
    halfWidthZ: 0.77,
    width: 0.22,
    height: 0.056,
    projectorCount: 3,
  })
  for (const side of [-1, 1]) {
    const frontBlade = createSweptLightBlade(
      [
        [2.22, 0.63, side * 0.44],
        [2.31, 0.61, side * 0.66],
        [2.19, 0.6, side * 0.78],
      ],
      0.012,
    )
    addLowerMesh(ctx, frontBlade, palette.drlMat, 0xdbeafe, 0.4, 24)

    const rearBlade = createSweptLightBlade(
      [
        [-2.25, 0.84, side * 0.74],
        [-2.32, 0.85, side * 0.48],
        [-2.34, 0.85, side * 0.1],
      ],
      0.014,
    )
    addLowerMesh(ctx, rearBlade, palette.tailMat, 0xdc2626, 0.45, 24)
  }

  return finalizeArchetypeShell('fastback_sedan', props, ctx, 0.3, 0.62)
}
