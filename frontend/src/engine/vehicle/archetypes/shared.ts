import * as THREE from 'three'
import type { VehicleProportions } from '../../../types/telemetry'
import {
  addWireframeOverlay,
  createAeroSideMirror,
  createFlushDoorHandle,
  createMultiElementLampHousing,
  createPanelShutLineGeometry,
  createPillarBeam,
  createRecessedWheelWellGeometry,
  createWheelArchCladding,
  createWindshieldWiperAssembly,
} from '../geometryUtils'
import type { ShellMaterialPalette } from '../materials'
import {
  ARCHETYPE_DEFAULT_ARCHITECTURES,
  type PartMovableEntry,
  type ShellBuildResult,
  type VehicleArchetypeId,
  WHEEL_RADIUS_M,
} from '../types'

export interface ShellAssemblerContext {
  lowerGroup: THREE.Group
  upperGroup: THREE.Group
  edges: THREE.LineSegments[]
  palette: ShellMaterialPalette
}

export function createShellAssemblerContext(palette: ShellMaterialPalette): ShellAssemblerContext {
  const lowerGroup = new THREE.Group()
  lowerGroup.userData.shellLayer = 'lower'
  const upperGroup = new THREE.Group()
  upperGroup.userData.shellLayer = 'upper'
  return {
    lowerGroup,
    upperGroup,
    edges: [],
    palette,
  }
}

function attachGroupGeometrySet(
  ctx: ShellAssemblerContext,
  target: 'lower' | 'upper',
  geoms: readonly THREE.BufferGeometry[],
  mat: THREE.Material,
  wireHex: number,
  wireOpacity: number,
  thresholdAngle = 18,
): void {
  const parent = target === 'lower' ? ctx.lowerGroup : ctx.upperGroup
  for (const geom of geoms) {
    const mesh = new THREE.Mesh(geom, mat)
    mesh.userData.shellLayer = target
    mesh.castShadow = false
    mesh.receiveShadow = true
    parent.add(mesh)
    if (wireOpacity > 0) {
      ctx.edges.push(addWireframeOverlay(parent, geom, wireHex, wireOpacity, thresholdAngle))
    }
  }
}

export function addLowerMesh(
  ctx: ShellAssemblerContext,
  geom: THREE.BufferGeometry,
  mat: THREE.Material,
  wireHex = 0x526074,
  wireOpacity = 0.36,
  thresholdAngle = 16,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geom, mat)
  mesh.userData.shellLayer = 'lower'
  mesh.castShadow = false
  mesh.receiveShadow = true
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
  wireHex = 0x738296,
  wireOpacity = 0.4,
  thresholdAngle = 16,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geom, mat)
  mesh.userData.shellLayer = 'upper'
  mesh.castShadow = false
  mesh.receiveShadow = true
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
    addUpperMesh(ctx, geom, mat, 0x475569, 0.32, 22)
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
    const mirror = createAeroSideMirror({ x, y, zSide: side, waistHalfZ, compact })
    const geoms = mirror.userData.geometries as THREE.BufferGeometry[]
    if (geoms[0]) {
      addUpperMesh(ctx, geoms[0], ctx.palette.paintMat, 0x526074, 0.36, 20)
    }
    if (geoms[1]) {
      addUpperMesh(ctx, geoms[1], ctx.palette.claddingMat, 0x475569, 0.25, 24)
    }
    if (geoms[2]) {
      addUpperMesh(ctx, geoms[2], ctx.palette.amberLampMat, 0xd99026, 0.28, 24)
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
      addLowerMesh(ctx, flareGeom, mat, 0x475569, 0.36, 20)

      const linerGeom = createRecessedWheelWellGeometry({
        centerX: axleX,
        centerY: archY,
        zSide: side,
        trackHalfZ: opts.trackHalfZ - opts.depthZ * 0.25,
        innerRadius: opts.innerRadius - 0.015,
        outerRadius: opts.innerRadius + 0.01,
        depthZ: 0.22,
        lipWidth: 0.016,
      })
      addLowerMesh(ctx, linerGeom, ctx.palette.claddingMat, 0x334155, 0.22, 24)
    }
  }
}

export function addDoorHandlePair(
  ctx: ShellAssemblerContext,
  opts: {
    xPositions: readonly number[]
    y: number
    bodyHalfZ: number
    recessed?: boolean
  },
): void {
  for (const x of opts.xPositions) {
    for (const side of [-1, 1]) {
      const handle = createFlushDoorHandle({
        x,
        y: opts.y,
        zSide: side,
        bodyHalfZ: opts.bodyHalfZ,
        recessed: opts.recessed,
      })
      const geoms = handle.userData.geometries as THREE.BufferGeometry[]
      if (geoms[0]) {
        addLowerMesh(ctx, geoms[0], ctx.palette.claddingMat, 0x334155, 0.25, 22)
      }
      if (geoms[1]) {
        addLowerMesh(
          ctx,
          geoms[1],
          opts.recessed ? ctx.palette.paintMat : ctx.palette.brightTrimMat,
          0x64748b,
          0.32,
          22,
        )
      }
    }
  }
}

export function addPanelShutLines(
  ctx: ShellAssemblerContext,
  paths: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>>,
  grooveRadius = 0.003,
  target: 'lower' | 'upper' = 'lower',
): void {
  for (const pts of paths) {
    const geom = createPanelShutLineGeometry(pts, grooveRadius, 28)
    attachGroupGeometrySet(ctx, target, [geom], ctx.palette.claddingMat, 0x334155, 0.2, 26)
  }
}

export function addWiperPair(
  ctx: ShellAssemblerContext,
  opts: {
    baseX: number
    baseY: number
    zOffsets?: readonly [number, number]
    armLength?: number
    bladeLength?: number
  },
): void {
  const zOffsets = opts.zOffsets ?? [-0.36, 0.14]
  for (const z of zOffsets) {
    const wiper = createWindshieldWiperAssembly({
      baseX: opts.baseX,
      baseY: opts.baseY,
      baseZ: z,
      armLength: opts.armLength,
      bladeLength: opts.bladeLength,
    })
    wiper.updateMatrix()
    const geoms = wiper.userData.geometries as THREE.BufferGeometry[]
    for (const g of geoms) {
      g.applyMatrix4(wiper.matrix)
    }
    attachGroupGeometrySet(ctx, 'upper', geoms, ctx.palette.claddingMat, 0x475569, 0.22, 24)
  }
}

export function addMultiElementLampPair(
  ctx: ShellAssemblerContext,
  opts: {
    kind: 'headlamp' | 'taillamp'
    x: number
    y: number
    halfWidthZ: number
    width?: number
    height?: number
    depth?: number
    projectorCount?: number
  },
): void {
  const emitterMat = opts.kind === 'headlamp' ? ctx.palette.drlMat : ctx.palette.tailMat
  for (const side of [-1, 1]) {
    const lamp = createMultiElementLampHousing({
      kind: opts.kind,
      x: opts.x,
      y: opts.y,
      zSide: side,
      halfWidthZ: opts.halfWidthZ,
      width: opts.width,
      height: opts.height,
      depth: opts.depth,
      projectorCount: opts.projectorCount,
    })
    const geoms = lamp.userData.geometries as THREE.BufferGeometry[]
    const [bucketGeom, drlBarGeom, lensGeom, ...projectorGeoms] = geoms
    if (bucketGeom) {
      addLowerMesh(ctx, bucketGeom, ctx.palette.claddingMat, 0x334155, 0.25, 22)
    }
    if (drlBarGeom) {
      addLowerMesh(ctx, drlBarGeom, emitterMat, 0x64748b, 0.2, 24)
    }
    for (const pg of projectorGeoms) {
      addLowerMesh(ctx, pg, emitterMat, 0x64748b, 0.18, 24)
    }
    if (lensGeom) {
      addLowerMesh(ctx, lensGeom, ctx.palette.glassMat, 0x94a3b8, 0.3, 20)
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
