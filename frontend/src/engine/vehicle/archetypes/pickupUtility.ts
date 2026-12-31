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
 * Pickup Utility: separate crew cab + rear cargo bed geometry, heavy skid plates,
 * exposed ladder frame rails, and rugged flared wheel wells.
 */
export function buildPickupUtilityShell(palette: ShellMaterialPalette): ShellBuildResult {
  const ctx = createShellAssemblerContext(palette)
  const props = ARCHETYPE_DEFAULT_PROPORTIONS.pickup_utility
  const frontAxle = 1.52
  const rearAxle = -1.52
  const archR = 0.445

  // 1. Separate Front Cab Lower Body (x = -0.24 to +2.46)
  const cabLowerShape = new THREE.Shape()
  cabLowerShape.moveTo(-0.24, 0.31)
  cabLowerShape.lineTo(frontAxle - archR, 0.31)
  cabLowerShape.absarc(frontAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.14, -0.14, true)
  cabLowerShape.lineTo(2.38, 0.31)
  cabLowerShape.lineTo(2.47, 0.62)
  cabLowerShape.lineTo(2.42, 1.04)
  cabLowerShape.lineTo(1.36, 1.1)
  cabLowerShape.lineTo(-0.24, 1.1)
  cabLowerShape.closePath()

  const cabLowerGeom = new THREE.ExtrudeGeometry(cabLowerShape, {
    depth: 1.76,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 20,
  })
  cabLowerGeom.translate(0, 0, -0.88)
  sculptBodyGeometry(cabLowerGeom, {
    halfWidth: 0.92,
    frontStart: 1.76,
    frontEnd: 2.48,
    frontTaper: 0.11,
    rearStart: -0.24,
    rearEnd: -0.24,
    rearTaper: 0.0,
    rockerY: 0.31,
    rockerTuck: 0.06,
    beltY: 1.09,
    creaseY: 0.84,
    creaseDepth: 0.035,
    hoodCrownXMin: 1.38,
    hoodCrownXMax: 2.4,
    hoodCrownLift: 0.025,
  })
  addLowerMesh(ctx, cabLowerGeom, palette.paintMat, 0x64748b, 0.45, 16)

  // 2. Separate Crew Cab Greenhouse (x = -0.30 to +1.32)
  const cabUpperShape = new THREE.Shape()
  cabUpperShape.moveTo(1.32, 1.08)
  cabUpperShape.lineTo(0.74, 1.74)
  cabUpperShape.quadraticCurveTo(0.62, 1.78, 0.44, 1.78)
  cabUpperShape.lineTo(-0.16, 1.78)
  cabUpperShape.quadraticCurveTo(-0.26, 1.76, -0.28, 1.66)
  cabUpperShape.lineTo(-0.3, 1.09)
  cabUpperShape.closePath()

  const cabUpperGeom = new THREE.ExtrudeGeometry(cabUpperShape, {
    depth: 1.54,
    bevelEnabled: true,
    bevelThickness: 0.042,
    bevelSize: 0.032,
    bevelSegments: 2,
    curveSegments: 16,
  })
  cabUpperGeom.translate(0, 0, -0.77)
  sculptBodyGeometry(cabUpperGeom, {
    halfWidth: 0.81,
    frontStart: 0.76,
    frontEnd: 1.34,
    frontTaper: 0.06,
    rearStart: -0.22,
    rearEnd: -0.32,
    rearTaper: 0.03,
    rockerY: 1.08,
    rockerTuck: 0.0,
    beltY: 1.09,
    creaseY: 1.09,
    creaseDepth: 0.0,
    tumblehomeTopY: 1.78,
    tumblehomeFactor: 0.13,
  })
  addUpperMesh(ctx, cabUpperGeom, palette.glassMat, 0x94a3b8, 0.5, 15)

  // Crew cab A, B, and upright rear C pillars
  addPillarPair(ctx, [1.3, 1.09, 0.78], [0.74, 1.75, 0.68], 0.078, 0.042)
  addPillarPair(ctx, [0.36, 1.1, 0.78], [0.36, 1.76, 0.68], 0.095, 0.038)
  addPillarPair(ctx, [-0.28, 1.1, 0.77], [-0.24, 1.74, 0.67], 0.115, 0.042)

  // 3. Separate Rear Open Cargo Bed (left/right walls + bed floor + front bulkhead + tailgate)
  const bedWallShape = new THREE.Shape()
  bedWallShape.moveTo(-2.44, 0.36)
  bedWallShape.lineTo(rearAxle - archR, 0.36)
  bedWallShape.absarc(rearAxle, WHEEL_RADIUS_M, archR, Math.PI + 0.08, -0.08, true)
  bedWallShape.lineTo(-0.36, 0.36)
  bedWallShape.lineTo(-0.36, 1.11)
  bedWallShape.lineTo(-2.46, 1.12)
  bedWallShape.lineTo(-2.46, 0.56)
  bedWallShape.closePath()

  for (const side of [-1, 1]) {
    const wallGeom = new THREE.ExtrudeGeometry(bedWallShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.02,
      bevelSegments: 2,
      curveSegments: 18,
    })
    wallGeom.translate(0, 0, side > 0 ? 0.72 : -0.88)
    addLowerMesh(ctx, wallGeom, palette.paintMat, 0x64748b, 0.48, 16)

    // Exposed heavy C-channel ladder frame rail visible under cab/bed gap & rear overhang
    const railShape = new THREE.Shape()
    railShape.moveTo(-2.28, 0.245)
    railShape.lineTo(2.2, 0.245)
    railShape.lineTo(2.25, 0.345)
    railShape.lineTo(-2.26, 0.355)
    railShape.closePath()
    const frameRailGeom = new THREE.ExtrudeGeometry(railShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 1,
    })
    frameRailGeom.translate(0, 0, side * 0.48 - 0.0375)
    addLowerMesh(ctx, frameRailGeom, palette.claddingMat, 0x475569, 0.45, 22)

    // Tubular utility bed side rails
    const bedRailGeom = new THREE.CylinderGeometry(0.02, 0.02, 1.98, 10)
    bedRailGeom.rotateZ(Math.PI / 2)
    bedRailGeom.translate(-1.41, 1.17, side * 0.8)
    addLowerMesh(ctx, bedRailGeom, palette.brightTrimMat, 0x94a3b8, 0.45, 22)
  }

  // Sculpted bed floor liner, front bed bulkhead & beveled rear hinged tailgate
  const bedFloorShape = new THREE.Shape()
  bedFloorShape.moveTo(-2.4, 0.61)
  bedFloorShape.lineTo(-0.39, 0.61)
  bedFloorShape.lineTo(-0.39, 0.665)
  bedFloorShape.lineTo(-2.4, 0.665)
  bedFloorShape.closePath()
  const bedFloorGeom = new THREE.ExtrudeGeometry(bedFloorShape, {
    depth: 1.44,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 1,
  })
  bedFloorGeom.translate(0, 0, -0.72)
  addLowerMesh(ctx, bedFloorGeom, palette.claddingMat, 0x475569, 0.45, 20)

  const bulkheadShape = new THREE.Shape()
  bulkheadShape.moveTo(-0.45, 0.64)
  bulkheadShape.lineTo(-0.37, 0.64)
  bulkheadShape.lineTo(-0.37, 1.11)
  bulkheadShape.lineTo(-0.45, 1.11)
  bulkheadShape.closePath()
  const bulkheadGeom = new THREE.ExtrudeGeometry(bulkheadShape, {
    depth: 1.44,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 1,
  })
  bulkheadGeom.translate(0, 0, -0.72)
  addLowerMesh(ctx, bulkheadGeom, palette.claddingMat, 0x475569, 0.42, 20)

  const tailgateShape = new THREE.Shape()
  tailgateShape.moveTo(-2.46, 0.63)
  tailgateShape.lineTo(-2.37, 0.63)
  tailgateShape.lineTo(-2.37, 1.12)
  tailgateShape.lineTo(-2.47, 1.12)
  tailgateShape.lineTo(-2.48, 0.85)
  tailgateShape.closePath()
  const tailgateGeom = new THREE.ExtrudeGeometry(tailgateShape, {
    depth: 1.48,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 2,
  })
  tailgateGeom.translate(0, 0, -0.74)
  addLowerMesh(ctx, tailgateGeom, palette.paintMat, 0x64748b, 0.5, 18)

  // Rugged squared wheel-arch flares
  addWheelArchSet(ctx, {
    frontAxleX: frontAxle,
    rearAxleX: rearAxle,
    trackHalfZ: 0.885,
    innerRadius: 0.44,
    outerRadius: 0.53,
    depthZ: 0.11,
    squared: true,
  })

  // Heavy front & rear step bumpers + exposed brushed aluminum skid plates
  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [2.3, 0.3],
        [2.5, 0.33],
        [2.52, 0.54],
        [2.36, 0.6],
        [2.26, 0.38],
      ],
      1.68,
      0.08,
    ),
    palette.claddingMat,
    0x475569,
    0.45,
    18,
  )

  const frontSkidGeom = createBumperContourGeometry(
    [
      [2.16, 0.24],
      [2.5, 0.31],
      [2.49, 0.39],
      [2.14, 0.32],
    ],
    1.04,
    0.04,
  )
  addLowerMesh(ctx, frontSkidGeom, palette.brightTrimMat, 0x94a3b8, 0.52, 18)

  addLowerMesh(
    ctx,
    createBumperContourGeometry(
      [
        [-2.28, 0.34],
        [-2.5, 0.36],
        [-2.51, 0.56],
        [-2.34, 0.6],
        [-2.24, 0.4],
      ],
      1.66,
      0.06,
    ),
    palette.claddingMat,
    0x475569,
    0.45,
    18,
  )

  // Large utility tow mirrors
  addMirrorPair(ctx, 1.02, 1.15, 0.84, false)

  // Bold horizontal block DRL + amber tow-hook accents + vertical tailgate lamp bars
  const frontGrilleBar = createSweptLightBlade(
    [
      [2.44, 0.92, -0.68],
      [2.47, 0.92, 0.0],
      [2.44, 0.92, 0.68],
    ],
    0.02,
  )
  addLowerMesh(ctx, frontGrilleBar, palette.drlMat, 0x38bdf8, 0.5, 24)

  for (const side of [-1, 1]) {
    const towHookGeom = new THREE.BoxGeometry(0.08, 0.04, 0.055)
    towHookGeom.translate(2.5, 0.36, side * 0.42)
    addLowerMesh(ctx, towHookGeom, palette.amberLampMat, 0xe59a2b, 0.45, 22)

    const tailCol = createSweptLightBlade(
      [
        [-2.47, 1.05, side * 0.78],
        [-2.48, 0.86, side * 0.79],
        [-2.47, 0.66, side * 0.78],
      ],
      0.02,
    )
    addLowerMesh(ctx, tailCol, palette.tailMat, 0xef4444, 0.5, 24)
  }

  return finalizeArchetypeShell('pickup_utility', props, ctx, 0.36, 0.74)
}
