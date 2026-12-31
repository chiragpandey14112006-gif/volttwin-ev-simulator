import * as THREE from 'three'
import {
  createBumperContourGeometry,
  createRoofRailGeometry,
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
 * Compact SUV: upright greenhouse, squared wheel-arch cladding, raised roof rails,
 * flat SUV hood, tall 190mm ground clearance, and split DRL front fascia.
 */
export function buildCompactSuvShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.compact_suv
  const frontAxle = 1.29
  const rearAxle = -1.29
  const archR = 0.415

  // Lower sculpted SUV tub with flat hood & squared wheel-arch cutouts
  const lowerShape = new THREE.Shape()
  lowerShape.moveTo(-1.98, 0.255)
  lowerShape.lineTo(rearAxle - archR, 0.255)
  lowerShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(frontAxle - archR, 0.255)
  lowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(2.0, 0.26)
  lowerShape.lineTo(2.06, 0.56)
  lowerShape.lineTo(1.98, 0.88)
  lowerShape.lineTo(1.88, 0.96)
  lowerShape.lineTo(1.06, 1.0)
  lowerShape.lineTo(-1.78, 1.03)
  lowerShape.lineTo(-2.02, 0.82)
  lowerShape.lineTo(-2.04, 0.54)
  lowerShape.closePath()

  const lowerGeom = new THREE.ExtrudeGeometry(lowerShape, {
    depth: 1.66,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 20,
  })
  lowerGeom.translate(0, 0, -0.83)
  sculptBodyGeometry(lowerGeom, {
    halfWidth: 0.88,
    frontStart: 1.4,
    frontEnd: 2.08,
    frontTaper: 0.14,
    rearStart: -1.45,
    rearEnd: -2.06,
    rearTaper: 0.12,
    rockerY: 0.26,
    rockerTuck: 0.08,
    beltY: 1.0,
    creaseY: 0.78,
    creaseDepth: 0.036,
    hoodCrownXMin: 1.08,
    hoodCrownXMax: 1.98,
    hoodCrownLift: 0.022,
  })
  addLowerMesh(ctx, lowerGeom, palette.paintMat, 0x64748b, 0.45, 15)

  // Upright SUV greenhouse with tumblehome
  const upperShape = new THREE.Shape()
  upperShape.moveTo(1.02, 0.98)
  upperShape.lineTo(0.36, 1.56)
  upperShape.quadraticCurveTo(0.2, 1.61, 0.0, 1.61)
  upperShape.lineTo(-1.32, 1.59)
  upperShape.quadraticCurveTo(-1.46, 1.58, -1.56, 1.46)
  upperShape.lineTo(-1.88, 1.02)
  upperShape.closePath()

  const upperGeom = new THREE.ExtrudeGeometry(upperShape, {
    depth: 1.42,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.035,
    bevelSegments: 2,
    curveSegments: 18,
  })
  upperGeom.translate(0, 0, -0.71)
  sculptBodyGeometry(upperGeom, {
    halfWidth: 0.75,
    frontStart: 0.55,
    frontEnd: 1.06,
    frontTaper: 0.06,
    rearStart: -1.35,
    rearEnd: -1.92,
    rearTaper: 0.09,
    rockerY: 0.98,
    rockerTuck: 0.0,
    beltY: 0.99,
    creaseY: 0.99,
    creaseDepth: 0.0,
    tumblehomeTopY: 1.61,
    tumblehomeFactor: 0.16,
  })
  addUpperMesh(ctx, upperGeom, palette.glassMat, 0x94a3b8, 0.5, 15)

  // A, B, C pillars
  addPillarPair(ctx, [1.0, 0.99, 0.72], [0.36, 1.57, 0.59], 0.072, 0.04)
  addPillarPair(ctx, [-0.28, 1.0, 0.72], [-0.28, 1.59, 0.59], 0.095, 0.036)
  addPillarPair(ctx, [-1.8, 1.03, 0.71], [-1.42, 1.56, 0.58], 0.145, 0.042)

  // Squared trapezoidal wheel-arch cladding
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.835,
    innerRadius: 0.41,
    outerRadius: 0.485,
    depthZ: 0.09,
    squared: true,
  })

  // Lower door body cladding & front/rear molded SUV bumpers + brushed skid garnish
  const frontBumper = createBumperContourGeometry(
    [
      [1.92, 0.24],
      [2.08, 0.27],
      [2.11, 0.44],
      [1.98, 0.52],
      [1.88, 0.34],
    ],
    1.54,
    0.1,
  )
  addLowerMesh(ctx, frontBumper, palette.claddingMat, 0x475569, 0.4, 18)

  const rearBumper = createBumperContourGeometry(
    [
      [-1.9, 0.24],
      [-2.07, 0.28],
      [-2.08, 0.48],
      [-1.96, 0.55],
      [-1.84, 0.36],
    ],
    1.56,
    0.09,
  )
  addLowerMesh(ctx, rearBumper, palette.claddingMat, 0x475569, 0.4, 18)

  const frontSkidGarnish = createBumperContourGeometry(
    [
      [2.04, 0.23],
      [2.12, 0.27],
      [2.12, 0.34],
      [2.02, 0.34],
    ],
    0.86,
    0.04,
  )
  addLowerMesh(ctx, frontSkidGarnish, palette.brightTrimMat, 0x94a3b8, 0.45, 20)

  // Raised anodized roof rails & small tailgate brow spoiler
  for (const side of [-1, 1]) {
    addUpperMesh(
      ctx,
      createRoofRailGeometry(0.18, -1.34, 1.615, side * 0.55, 0.042),
      palette.brightTrimMat,
      0x94a3b8,
      0.5,
      18,
    )
  }
  addUpperMesh(
    ctx,
    createSpoilerGeometry(
      [
        [-1.48, 1.56],
        [-1.68, 1.58],
        [-1.7, 1.53],
        [-1.5, 1.51],
      ],
      1.12,
    ),
    palette.paintMat,
    0x64748b,
    0.45,
  )

  // Wing mirrors
  addMirrorPair(ctx, 0.72, 1.04, 0.76, false)

  // Split DRL front fascia (upper brow DRLs + lower bumper projector headlamps)
  for (const side of [-1, 1]) {
    const upperDrl = createSweptLightBlade(
      [
        [1.94, 0.89, side * 0.42],
        [1.99, 0.88, side * 0.62],
        [1.9, 0.87, side * 0.75],
      ],
      0.014,
    )
    addLowerMesh(ctx, upperDrl, palette.drlMat, 0x38bdf8, 0.5, 24)

    const lowerPod = createSweptLightBlade(
      [
        [2.02, 0.64, side * 0.58],
        [2.04, 0.63, side * 0.7],
        [1.98, 0.61, side * 0.74],
      ],
      0.022,
    )
    addLowerMesh(ctx, lowerPod, palette.drlMat, 0x38bdf8, 0.4, 24)

    const tailLamp = createSweptLightBlade(
      [
        [-1.99, 0.86, side * 0.74],
        [-2.03, 0.85, side * 0.62],
        [-2.03, 0.85, side * 0.46],
      ],
      0.018,
    )
    addLowerMesh(ctx, tailLamp, palette.tailMat, 0xef4444, 0.5, 24)
  }

  return finalizeArchetypeShell('compact_suv', props, ctx)
}
