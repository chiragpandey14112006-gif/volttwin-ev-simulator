import * as THREE from 'three'
import {
  addWireframeOverlay,
  createPillarBeam,
  createWheelArchCladding,
  createWingMirror,
} from '../geometryUtils'
import type { ShellMaterialPalette } from '../materials'
import {
  ARCHETYPE_DEFAULT_ARCHITECTURES,
  type PartMovableEntry,
  type ShellBuildResult,
  type VehicleArchetypeId,
  WHEEL_RADIUS_M,
} from '../types'
import type { VehicleProportions } from '../../../types/telemetry'

export interface ShellAssemblerContext {
  lowerGroup: THREE.Group
  upperGroup: THREE.Group
  edges: THREE.LineSegments[]
  palette: ShellMaterialPalette
}

export function createShellAssemblerContext(palette: ShellMaterialPalette): ShellAssemblerContext {
  return {
    lowerGroup: new THREE.Group(),
    upperGroup: new THREE.Group(),
    edges: [],
    palette,
  }
}

export function addLowerMesh(
  ctx: ShellAssemblerContext,
  geom: THREE.BufferGeometry,
  mat: THREE.Material,
  wireHex = 0x64748b,
  wireOpacity = 0.42,
  thresholdAngle = 16,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geom, mat)
  ctx.lowerGroup.add(mesh)
  if (wireOpacity > 0) {
    ctx.edges.push(addWireframeOverlay(ctx.lowerGroup, geom, wireHex, wireOpacity, thresholdAngle))
  }
  return mesh
}

export function addUpperMesh(
  ctx: ShellAssemblerContext,
  geom: THREE.BufferGeometry,
  mat: THREE.Material,
  wireHex = 0x94a3b8,
  wireOpacity = 0.46,
  thresholdAngle = 16,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geom, mat)
  ctx.upperGroup.add(mesh)
  if (wireOpacity > 0) {
    ctx.edges.push(addWireframeOverlay(ctx.upperGroup, geom, wireHex, wireOpacity, thresholdAngle))
  }
  return mesh
}

export function addPillarPair(
  ctx: ShellAssemblerContext,
  bottom: readonly [number, number, number],
  top: readonly [number, number, number],
  widthX: number,
  thicknessZ: number,
  mat: THREE.Material = ctx.palette.claddingMat,
): void {
  for (const side of [-1, 1]) {
    const geom = createPillarBeam(
      new THREE.Vector3(bottom[0], bottom[1], side * bottom[2]),
      new THREE.Vector3(top[0], top[1], side * top[2]),
      widthX,
      thicknessZ,
    )
    addUpperMesh(ctx, geom, mat, 0x475569, 0.35, 22)
  }
}

export function addMirrorPair(
  ctx: ShellAssemblerContext,
  x: number,
  y: number,
  waistHalfZ: number,
  compact = false,
): void {
  for (const side of [-1, 1]) {
    const mirror = createWingMirror(x, y, side, waistHalfZ, compact)
    const geoms = mirror.userData.geometries as THREE.BufferGeometry[]
    if (geoms[0]) {
      addUpperMesh(ctx, geoms[0], ctx.palette.paintMat, 0x64748b, 0.4, 20)
    }
    if (geoms[1]) {
      addUpperMesh(ctx, geoms[1], ctx.palette.claddingMat, 0x475569, 0.25, 24)
    }
  }
}

export function addWheelArchSet(
  ctx: ShellAssemblerContext,
  opts: {
    frontAxleX: number
    rearAxleX: number
    archY?: number
    trackHalfZ: number
    innerRadius: number
    outerRadius: number
    depthZ: number
    squared?: boolean
    mat?: THREE.Material
  },
): void {
  const archY = opts.archY ?? WHEEL_RADIUS_M
  const mat = opts.mat ?? ctx.palette.claddingMat
  for (const axleX of [opts.frontAxleX, opts.rearAxleX]) {
    for (const side of [-1, 1]) {
      const flareGeom = createWheelArchCladding({
        centerX: axleX,
        centerY: archY,
        zSide: side,
        trackHalfZ: opts.trackHalfZ,
        innerRadius: opts.innerRadius,
        outerRadius: opts.outerRadius,
        depthZ: opts.depthZ,
        squared: opts.squared,
      })
      addLowerMesh(ctx, flareGeom, mat, 0x475569, 0.4, 20)
    }
  }
}

export function finalizeArchetypeShell(
  archetype: VehicleArchetypeId,
  refProportions: VehicleProportions,
  ctx: ShellAssemblerContext,
  lowerExplodeY = 0.34,
  upperExplodeY = 0.68,
): ShellBuildResult {
  const lowerPos = new THREE.Vector3(0, 0, 0)
  const lowerExploded = new THREE.Vector3(0, lowerExplodeY, 0)
  const upperPos = new THREE.Vector3(0, 0, 0)
  const upperExploded = new THREE.Vector3(0, upperExplodeY, 0)

  const movableEntries: PartMovableEntry[] = [
    {
      obj: ctx.lowerGroup,
      baseAssembledPosition: lowerPos.clone(),
      baseExplodedPosition: lowerExploded.clone(),
      assembledPosition: lowerPos,
      explodedPosition: lowerExploded,
      anchorMode: 'shell_lower',
    },
    {
      obj: ctx.upperGroup,
      baseAssembledPosition: upperPos.clone(),
      baseExplodedPosition: upperExploded.clone(),
      assembledPosition: upperPos,
      explodedPosition: upperExploded,
      anchorMode: 'shell_upper',
    },
  ]

  const defaults = ARCHETYPE_DEFAULT_ARCHITECTURES[archetype]
  return {
    archetype,
    frontFasciaStyle: defaults.front_fascia_style,
    paintFinishPreset: defaults.paint_finish_preset,
    aeroPackage: defaults.aero_package,
    refProportions,
    groups: [ctx.lowerGroup, ctx.upperGroup],
    materials: ctx.palette.allMaterials,
    edges: ctx.edges,
    movableEntries,
  }
}
