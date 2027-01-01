import * as THREE from 'three'
import {
  createBumperContourGeometry,
  createChamferedPanelGeometry,
  createSpoilerGeometry,
  createSweptLightBlade,
  createWindshieldWiperAssembly,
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
 * Hatchback: compact front/rear overhangs, steeply raked rear hatch glass with rear wiper
 * and high-mount stop lamp, sporty bumper air curtains, and crisp beltline kink.
 */
export function buildHatchbackShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.hatchback
  const frontAxle = 1.23
  const rearAxle = -1.23
  const archR = 0.405

  // Compact tub with tight overhangs and crisp rear quarter beltline kink
  const lowerShape = new THREE.Shape()
  lowerShape.moveTo(-1.74, 0.225)
  lowerShape.lineTo(rearAxle - archR, 0.225)
  lowerShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.24, -0.24, true)
  lowerShape.lineTo(frontAxle - archR, 0.225)
  lowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.24, -0.24, true)
  lowerShape.lineTo(1.84, 0.225)
  lowerShape.lineTo(1.92, 0.48)
  lowerShape.lineTo(1.83, 0.78)
  lowerShape.lineTo(0.98, 0.94)
  lowerShape.lineTo(-0.92, 0.96)
  lowerShape.lineTo(-1.68, 1.04)
  lowerShape.lineTo(-1.81, 0.72)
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
    beltY: 0.96,
    creaseY: 0.73,
    creaseDepth: 0.042,
    hoodCrownXMin: 1.0,
    hoodCrownXMax: 1.84,
    hoodCrownLift: 0.02,
  })
  addLowerMesh(ctx, lowerGeom, palette.paintMat, 0x526074, 0.4, 15)

  // Steeply raked rear hatch greenhouse
  const upperShape = new THREE.Shape()
  upperShape.moveTo(0.96, 0.93)
  upperShape.lineTo(0.28, 1.48)
  upperShape.quadraticCurveTo(0.1, 1.52, -0.1, 1.52)
  upperShape.lineTo(-1.26, 1.5)
  upperShape.quadraticCurveTo(-1.38, 1.49, -1.45, 1.38)
  upperShape.lineTo(-1.7, 1.02)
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
    rearStart: -1.28,
    rearEnd: -1.72,
    rearTaper: 0.08,
    rockerY: 0.93,
    rockerTuck: 0.0,
    beltY: 0.96,
    creaseY: 0.96,
    creaseDepth: 0.0,
    tumblehomeTopY: 1.52,
    tumblehomeFactor: 0.15,
  })
  addUpperMesh(ctx, upperGeom, palette.glassMat, 0x738296, 0.44, 15)

  // A, B, and steep wraparound C pillars
  addPillarPair(ctx, [0.96, 0.94, 0.71], [0.28, 1.49, 0.58], 0.068, 0.035)
  addPillarPair(ctx, [-0.28, 0.95, 0.71], [-0.28, 1.5, 0.58], 0.085, 0.032)
  addPillarPair(ctx, [-1.66, 1.03, 0.69], [-1.36, 1.46, 0.57], 0.145, 0.04)

  // Clean urban rounded wheel arches + recessed wheel wells
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.815,
    innerRadius: 0.4,
    outerRadius: 0.452,
    depthZ: 0.06,
    squared: false,
  })

  // Tight urban front & rear bumpers + sporty front bumper air curtains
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
    0.36,
    18,
  )

  for (const side of [-1, 1]) {
    const airCurtainDuct = createChamferedPanelGeometry(0.065, 0.16, 0.12, 0.008, 0.012)
    airCurtainDuct.rotateY(side * -0.28)
    airCurtainDuct.translate(1.86, 0.43, side * 0.66)
    addLowerMesh(ctx, airCurtainDuct, palette.claddingMat, 0x334155, 0.3, 22)

    const airCurtainVane = createChamferedPanelGeometry(0.055, 0.016, 0.11, 0.002, 0.004)
    airCurtainVane.rotateY(side * -0.28)
    airCurtainVane.translate(1.88, 0.43, side * 0.66)
    addLowerMesh(ctx, airCurtainVane, palette.brightTrimMat, 0x94a3b8, 0.35, 22)
  }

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
    0.36,
    18,
  )

  // Flush roof-edge hatch spoiler + high-mount stop lamp (HMSL)
  addUpperMesh(
    ctx,
    createSpoilerGeometry(
      [
        [-1.32, 1.49],
        [-1.64, 1.52],
        [-1.66, 1.46],
        [-1.4, 1.44],
      ],
      1.16,
    ),
    palette.paintMat,
    0x526074,
    0.42,
  )

  const hmslGeom = createChamferedPanelGeometry(0.032, 0.022, 0.34, 0.004, 0.006)
  hmslGeom.translate(-1.65, 1.49, 0)
  addUpperMesh(ctx, hmslGeom, palette.tailMat, 0xdc2626, 0.4, 24)

  // Rear hatch wiper mounted flush on the steeply raked rear glass
  const rearWiper = createWindshieldWiperAssembly({
    baseX: -1.68,
    baseY: 1.04,
    baseZ: 0.0,
    armLength: 0.16,
    bladeLength: 0.3,
    sweepAngleRad: 0,
    rakeAngleRad: -0.52,
  })
  for (const wg of rearWiper.userData.geometries as THREE.BufferGeometry[]) {
    wg.rotateZ(-0.52)
    wg.translate(-1.68, 1.04, -0.06)
    addUpperMesh(ctx, wg, palette.claddingMat, 0x475569, 0.25, 24)
  }

  // Compact wing mirrors, flush handles, front wipers, and door/beltline kink shut lines
  addMirrorPair(ctx, 0.68, 0.99, 0.74, true)
  addDoorHandlePair(ctx, { xPositions: [0.36, -0.52], y: 0.86, bodyHalfZ: 0.84, recessed: true })
  addWiperPair(ctx, { baseX: 0.98, baseY: 0.95 })
  addPanelShutLines(
    ctx,
    [
      [
        [0.78, 0.34, 0.83],
        [0.82, 0.93, 0.81],
      ],
      [
        [0.78, 0.34, -0.83],
        [0.82, 0.93, -0.81],
      ],
      [
        [-0.28, 0.34, 0.84],
        [-0.28, 0.95, 0.82],
      ],
      [
        [-0.28, 0.34, -0.84],
        [-0.28, 0.95, -0.82],
      ],
    ],
    0.003,
  )

  // Multi-element headlamps + C-bracket DRL & vertical hatch corner taillights
  addMultiElementLampPair(ctx, {
    kind: 'headlamp',
    x: 1.84,
    y: 0.72,
    halfWidthZ: 0.74,
    width: 0.19,
    height: 0.072,
    projectorCount: 2,
  })
  for (const side of [-1, 1]) {
    const headlamp = createSweptLightBlade(
      [
        [1.82, 0.76, side * 0.44],
        [1.88, 0.74, side * 0.64],
        [1.79, 0.65, side * 0.71],
      ],
      0.014,
    )
    addLowerMesh(ctx, headlamp, palette.drlMat, 0xdbeafe, 0.4, 24)

    const tailLamp = createSweptLightBlade(
      [
        [-1.73, 1.0, side * 0.66],
        [-1.78, 0.86, side * 0.72],
        [-1.76, 0.72, side * 0.7],
      ],
      0.017,
    )
    addLowerMesh(ctx, tailLamp, palette.tailMat, 0xdc2626, 0.45, 24)
  }

  return finalizeArchetypeShell('hatchback', props, ctx)
}
