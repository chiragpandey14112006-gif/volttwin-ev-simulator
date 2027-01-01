import * as THREE from 'three'
import {
  createBumperContourGeometry,
  createChamferedPanelGeometry,
  createRoofRailGeometry,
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
 * Compact SUV: upright bluff fascia, bold squared fender cladding, sculpted hood power-dome,
 * functional roof rails, upright D-pillar, rear roof spoiler, and full-width LED light bars.
 */
export function buildCompactSuvShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.compact_suv
  const frontAxle = 1.29
  const rearAxle = -1.29
  const archR = 0.42

  // Lower sculpted SUV tub with upright bluff nose & squared wheel-arch cutouts
  const lowerShape = new THREE.Shape()
  lowerShape.moveTo(-1.98, 0.255)
  lowerShape.lineTo(rearAxle - archR, 0.255)
  lowerShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(frontAxle - archR, 0.255)
  lowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.22, -0.22, true)
  lowerShape.lineTo(2.01, 0.26)
  lowerShape.lineTo(2.08, 0.52)
  lowerShape.lineTo(2.05, 0.89)
  lowerShape.lineTo(1.94, 0.96)
  lowerShape.lineTo(1.06, 1.0)
  lowerShape.lineTo(-1.82, 1.03)
  lowerShape.lineTo(-2.03, 0.86)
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
    frontStart: 1.44,
    frontEnd: 2.1,
    frontTaper: 0.11,
    rearStart: -1.48,
    rearEnd: -2.06,
    rearTaper: 0.1,
    rockerY: 0.26,
    rockerTuck: 0.07,
    beltY: 1.0,
    creaseY: 0.78,
    creaseDepth: 0.04,
    hoodCrownXMin: 1.08,
    hoodCrownXMax: 2.0,
    hoodCrownLift: 0.025,
  })
  addLowerMesh(ctx, lowerGeom, palette.paintMat, 0x526074, 0.4, 15)

  // Sculpted Hood Power-Dome
  const hoodPowerDome = createSymmetricLoftGeometry([
    {
      x: 1.12,
      halfProfile: [
        [0.985, 0.0],
        [0.985, 0.56],
        [1.018, 0.42],
        [1.038, 0.22],
        [1.044, 0.0],
      ],
    },
    {
      x: 1.56,
      halfProfile: [
        [0.975, 0.0],
        [0.975, 0.5],
        [1.01, 0.36],
        [1.03, 0.18],
        [1.036, 0.0],
      ],
    },
    {
      x: 1.94,
      halfProfile: [
        [0.945, 0.0],
        [0.945, 0.42],
        [0.97, 0.3],
        [0.982, 0.15],
        [0.986, 0.0],
      ],
    },
  ])
  addLowerMesh(ctx, hoodPowerDome, palette.paintMat, 0x64748b, 0.36, 18)

  // Upright boxy SUV greenhouse with tumblehome and upright D-pillar profile
  const upperShape = new THREE.Shape()
  upperShape.moveTo(1.02, 0.98)
  upperShape.lineTo(0.36, 1.57)
  upperShape.quadraticCurveTo(0.22, 1.62, 0.02, 1.62)
  upperShape.lineTo(-1.46, 1.6)
  upperShape.quadraticCurveTo(-1.6, 1.59, -1.68, 1.48)
  upperShape.lineTo(-1.92, 1.03)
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
    rearStart: -1.45,
    rearEnd: -1.94,
    rearTaper: 0.07,
    rockerY: 0.98,
    rockerTuck: 0.0,
    beltY: 0.99,
    creaseY: 0.99,
    creaseDepth: 0.0,
    tumblehomeTopY: 1.62,
    tumblehomeFactor: 0.15,
  })
  addUpperMesh(ctx, upperGeom, palette.glassMat, 0x738296, 0.44, 15)

  // A, B, C, and distinct upright D pillars
  addPillarPair(ctx, [1.0, 0.99, 0.72], [0.36, 1.58, 0.59], 0.072, 0.04)
  addPillarPair(ctx, [-0.24, 1.0, 0.72], [-0.24, 1.6, 0.59], 0.095, 0.036)
  addPillarPair(ctx, [-1.14, 1.02, 0.72], [-1.06, 1.59, 0.59], 0.088, 0.036)
  addPillarPair(ctx, [-1.88, 1.04, 0.71], [-1.58, 1.56, 0.58], 0.135, 0.042)

  // Bold squared trapezoidal wheel-arch cladding + recessed wheel wells
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.84,
    innerRadius: 0.415,
    outerRadius: 0.498,
    depthZ: 0.1,
    squared: true,
  })

  // Lower door body rocker cladding connecting front and rear squared arches
  for (const side of [-1, 1]) {
    const rockerClad = createChamferedPanelGeometry(1.74, 0.14, 0.06, 0.008, 0.012)
    rockerClad.translate(0.0, 0.32, side * 0.855)
    addLowerMesh(ctx, rockerClad, palette.claddingMat, 0x334155, 0.3, 20)
  }

  // Upright bluff front grille surround & SUV bumpers + brushed skid garnish
  const bluffGrilleInsert = createChamferedPanelGeometry(0.1, 0.28, 1.18, 0.012, 0.018)
  bluffGrilleInsert.translate(2.04, 0.64, 0.0)
  addLowerMesh(ctx, bluffGrilleInsert, palette.claddingMat, 0x334155, 0.35, 20)

  const frontBumper = createBumperContourGeometry(
    [
      [1.92, 0.24],
      [2.09, 0.27],
      [2.12, 0.45],
      [2.01, 0.54],
      [1.88, 0.34],
    ],
    1.56,
    0.09,
  )
  addLowerMesh(ctx, frontBumper, palette.claddingMat, 0x475569, 0.36, 18)

  const rearBumper = createBumperContourGeometry(
    [
      [-1.9, 0.24],
      [-2.08, 0.28],
      [-2.09, 0.49],
      [-1.97, 0.56],
      [-1.84, 0.36],
    ],
    1.56,
    0.08,
  )
  addLowerMesh(ctx, rearBumper, palette.claddingMat, 0x475569, 0.36, 18)

  const frontSkidGarnish = createBumperContourGeometry(
    [
      [2.04, 0.23],
      [2.13, 0.27],
      [2.13, 0.35],
      [2.02, 0.35],
    ],
    0.9,
    0.04,
  )
  addLowerMesh(ctx, frontSkidGarnish, palette.brightTrimMat, 0x94a3b8, 0.4, 20)

  // Functional anodized roof rails & rear roof spoiler
  for (const side of [-1, 1]) {
    addUpperMesh(
      ctx,
      createRoofRailGeometry(0.24, -1.48, 1.62, side * 0.55, 0.045),
      palette.brightTrimMat,
      0x94a3b8,
      0.45,
      18,
    )
  }
  addUpperMesh(
    ctx,
    createSpoilerGeometry(
      [
        [-1.54, 1.59],
        [-1.8, 1.61],
        [-1.82, 1.54],
        [-1.58, 1.52],
      ],
      1.18,
    ),
    palette.paintMat,
    0x526074,
    0.4,
  )

  // Aero wing mirrors, flush door handles, wipers, and shut lines
  addMirrorPair(ctx, 0.72, 1.04, 0.76, false)
  addDoorHandlePair(ctx, { xPositions: [0.36, -0.58], y: 0.91, bodyHalfZ: 0.87, recessed: true })
  addWiperPair(ctx, { baseX: 1.04, baseY: 1.01 })
  addPanelShutLines(
    ctx,
    [
      [
        [0.82, 0.38, 0.86],
        [0.86, 0.98, 0.84],
      ],
      [
        [0.82, 0.38, -0.86],
        [0.86, 0.98, -0.84],
      ],
      [
        [-0.24, 0.38, 0.87],
        [-0.24, 0.99, 0.85],
      ],
      [
        [-0.24, 0.38, -0.87],
        [-0.24, 0.99, -0.85],
      ],
      [
        [1.12, 0.99, -0.68],
        [1.96, 0.94, -0.6],
        [1.96, 0.94, 0.6],
        [1.12, 0.99, 0.68],
      ],
    ],
    0.003,
  )

  // Multi-element lower projector headlamps & rear taillamp housings + full-width LED light bars
  addMultiElementLampPair(ctx, {
    kind: 'headlamp',
    x: 2.02,
    y: 0.66,
    halfWidthZ: 0.78,
    width: 0.2,
    height: 0.082,
    projectorCount: 2,
  })
  addMultiElementLampPair(ctx, {
    kind: 'taillamp',
    x: -2.01,
    y: 0.84,
    halfWidthZ: 0.78,
    width: 0.22,
    height: 0.074,
    projectorCount: 3,
  })

  const frontFullLightBar = createSweptLightBlade(
    [
      [1.95, 0.9, -0.74],
      [2.02, 0.91, -0.4],
      [2.04, 0.91, 0.0],
      [2.02, 0.91, 0.4],
      [1.95, 0.9, 0.74],
    ],
    0.015,
  )
  addLowerMesh(ctx, frontFullLightBar, palette.drlMat, 0xdbeafe, 0.4, 24)

  const rearFullLightBar = createSweptLightBlade(
    [
      [-1.99, 0.87, -0.74],
      [-2.04, 0.87, -0.4],
      [-2.05, 0.87, 0.0],
      [-2.04, 0.87, 0.4],
      [-1.99, 0.87, 0.74],
    ],
    0.016,
  )
  addLowerMesh(ctx, rearFullLightBar, palette.tailMat, 0xdc2626, 0.45, 24)

  return finalizeArchetypeShell('compact_suv', props, ctx)
}
