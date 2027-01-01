import * as THREE from 'three'
import {
  createBumperContourGeometry,
  createChamferedPanelGeometry,
  createSpoilerGeometry,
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
 * Coupé SUV: aggressively sloping fastback C-pillar roofline, wider muscular rear haunches,
 * recessed rear ducktail lip, aerodynamic lower splitter, and sharp triangular DRL signature.
 */
export function buildCoupeSuvShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.coupe_suv
  const frontAxle = 1.36
  const rearAxle = -1.36
  const archR = 0.425

  // Athletic lower tub with muscular rear haunches and rising wedge beltline
  const lowerShape = new THREE.Shape()
  lowerShape.moveTo(-2.14, 0.25)
  lowerShape.lineTo(rearAxle - archR, 0.25)
  lowerShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(frontAxle - archR, 0.25)
  lowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(2.14, 0.24)
  lowerShape.lineTo(2.24, 0.48)
  lowerShape.lineTo(2.13, 0.78)
  lowerShape.lineTo(1.16, 0.96)
  lowerShape.lineTo(-1.84, 1.07)
  lowerShape.lineTo(-2.18, 1.11)
  lowerShape.lineTo(-2.23, 0.93)
  lowerShape.lineTo(-2.18, 0.5)
  lowerShape.closePath()

  const lowerGeom = new THREE.ExtrudeGeometry(lowerShape, {
    depth: 1.74,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.045,
    bevelSegments: 3,
    curveSegments: 22,
  })
  lowerGeom.translate(0, 0, -0.87)
  sculptBodyGeometry(lowerGeom, {
    halfWidth: 0.94,
    frontStart: 1.48,
    frontEnd: 2.24,
    frontTaper: 0.22,
    rearStart: -1.62,
    rearEnd: -2.25,
    rearTaper: 0.14,
    rockerY: 0.24,
    rockerTuck: 0.09,
    beltY: 1.0,
    creaseY: 0.76,
    creaseDepth: 0.052,
    haunchX: -1.34,
    haunchSpan: 0.8,
    haunchFlare: 0.125,
    hoodCrownXMin: 1.14,
    hoodCrownXMax: 2.12,
    hoodCrownLift: 0.03,
  })
  addLowerMesh(ctx, lowerGeom, palette.paintMat, 0x526074, 0.4, 15)

  // Aggressively sloping fastback C-pillar roofline & lofted greenhouse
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
      x: 0.22,
      halfProfile: [
        [0.98, 0.0],
        [0.98, 0.78],
        [1.29, 0.68],
        [1.52, 0.52],
        [1.55, 0.0],
      ],
    },
    {
      x: -0.52,
      halfProfile: [
        [1.01, 0.0],
        [1.01, 0.79],
        [1.25, 0.67],
        [1.41, 0.5],
        [1.44, 0.0],
      ],
    },
    {
      x: -1.36,
      halfProfile: [
        [1.04, 0.0],
        [1.04, 0.8],
        [1.17, 0.66],
        [1.25, 0.48],
        [1.27, 0.0],
      ],
    },
    {
      x: -2.12,
      halfProfile: [
        [1.06, 0.0],
        [1.06, 0.74],
        [1.08, 0.65],
        [1.11, 0.44],
        [1.12, 0.0],
      ],
    },
  ])
  addUpperMesh(ctx, coupeRoofLoft, palette.glassMat, 0x738296, 0.44, 16)

  // Fastback A, B, and sharply raked C pillars
  addPillarPair(ctx, [1.14, 0.96, 0.77], [0.22, 1.52, 0.52], 0.068, 0.036)
  addPillarPair(ctx, [-0.26, 1.0, 0.78], [-0.32, 1.46, 0.51], 0.08, 0.032)
  addPillarPair(ctx, [-2.06, 1.06, 0.74], [-1.05, 1.32, 0.49], 0.115, 0.04)

  // Sculpted muscular round wheel-arch flares + recessed wheel wells
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.89,
    innerRadius: 0.42,
    outerRadius: 0.478,
    depthZ: 0.08,
    squared: false,
  })

  // Recessed rear ducktail lip & under-lip shadow channel
  addLowerMesh(
    ctx,
    createSpoilerGeometry(
      [
        [-1.98, 1.06],
        [-2.28, 1.17],
        [-2.29, 1.12],
        [-2.14, 1.03],
      ],
      1.36,
    ),
    palette.paintMat,
    0x526074,
    0.45,
  )
  const ducktailRecess = createChamferedPanelGeometry(0.08, 0.04, 1.28, 0.006, 0.01)
  ducktailRecess.translate(-2.2, 1.02, 0.0)
  addLowerMesh(ctx, ducktailRecess, palette.claddingMat, 0x334155, 0.25, 22)

  // Aerodynamic lower front splitter & sport aero bumpers + rear diffuser strakes
  const frontSplitter = createBumperContourGeometry(
    [
      [2.06, 0.2],
      [2.32, 0.22],
      [2.3, 0.27],
      [2.04, 0.25],
    ],
    1.56,
    0.16,
  )
  addLowerMesh(ctx, frontSplitter, palette.brightTrimMat, 0x94a3b8, 0.42, 20)

  const frontBumper = createBumperContourGeometry(
    [
      [2.04, 0.24],
      [2.25, 0.26],
      [2.27, 0.43],
      [2.13, 0.51],
      [1.98, 0.31],
    ],
    1.54,
    0.15,
  )
  addLowerMesh(ctx, frontBumper, palette.claddingMat, 0x475569, 0.36, 18)

  const rearBumper = createBumperContourGeometry(
    [
      [-2.04, 0.23],
      [-2.23, 0.26],
      [-2.25, 0.46],
      [-2.11, 0.52],
      [-1.96, 0.32],
    ],
    1.58,
    0.14,
  )
  addLowerMesh(ctx, rearBumper, palette.claddingMat, 0x475569, 0.36, 18)

  for (const zStrake of [-0.42, -0.14, 0.14, 0.42]) {
    const fin = createChamferedPanelGeometry(0.18, 0.09, 0.022, 0.004, 0.005)
    fin.translate(-2.16, 0.27, zStrake)
    addLowerMesh(ctx, fin, palette.claddingMat, 0x475569, 0.3, 22)
  }

  // Aero mirrors, flush pop-out handles, wipers, and shut lines
  addMirrorPair(ctx, 0.8, 1.01, 0.78, false)
  addDoorHandlePair(ctx, { xPositions: [0.42, -0.58], y: 0.9, bodyHalfZ: 0.9, recessed: false })
  addWiperPair(ctx, { baseX: 1.15, baseY: 0.98 })
  addPanelShutLines(
    ctx,
    [
      [
        [0.88, 0.36, 0.89],
        [0.92, 0.96, 0.87],
      ],
      [
        [0.88, 0.36, -0.89],
        [0.92, 0.96, -0.87],
      ],
      [
        [-0.24, 0.36, 0.9],
        [-0.24, 0.99, 0.88],
      ],
      [
        [-0.24, 0.36, -0.9],
        [-0.24, 0.99, -0.88],
      ],
    ],
    0.003,
  )

  // Multi-element headlamps + sharp triangular DRL signature
  addMultiElementLampPair(ctx, {
    kind: 'headlamp',
    x: 2.13,
    y: 0.71,
    halfWidthZ: 0.78,
    width: 0.22,
    height: 0.068,
    projectorCount: 3,
  })
  for (const side of [-1, 1]) {
    const triDrl = createSweptLightBlade(
      [
        [2.08, 0.82, side * 0.44],
        [2.21, 0.77, side * 0.66],
        [2.06, 0.67, side * 0.78],
        [2.08, 0.82, side * 0.44],
      ],
      0.013,
    )
    addLowerMesh(ctx, triDrl, palette.drlMat, 0xdbeafe, 0.42, 24)
  }

  // Full-width rear light blade spanning across the muscular rear haunches
  const rearLightBar = createSweptLightBlade(
    [
      [-2.14, 0.94, -0.78],
      [-2.21, 0.96, -0.45],
      [-2.24, 0.97, 0.0],
      [-2.21, 0.96, 0.45],
      [-2.14, 0.94, 0.78],
    ],
    0.018,
  )
  addLowerMesh(ctx, rearLightBar, palette.tailMat, 0xdc2626, 0.48, 24)

  return finalizeArchetypeShell('coupe_suv', props, ctx)
}
