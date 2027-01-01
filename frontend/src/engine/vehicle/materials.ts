import * as THREE from 'three'
import type { PaintFinishPreset } from '../../types/telemetry'

export function makePartMat(
  color: number,
  metalness: number,
  roughness: number,
  emissive = 0x000000,
  envMapIntensity = 1.25,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    envMapIntensity,
    emissive,
    emissiveIntensity: 0.0,
    userData: {
      baseColorHex: color,
      baseEmissiveHex: emissive,
      baseRoughness: roughness,
      baseEnvMapIntensity: envMapIntensity,
      baseOpacity: 1.0,
      baseTransparent: false,
      baseDepthWrite: true,
    },
  })
}

export function makePhysicalPartMat(
  params: THREE.MeshPhysicalMaterialParameters & {
    color: number
    metalness: number
    roughness: number
    emissive?: number
    envMapIntensity?: number
  },
): THREE.MeshPhysicalMaterial {
  const emissive = params.emissive ?? 0x000000
  const envMapIntensity = params.envMapIntensity ?? 1.3
  const opacity = params.opacity ?? 1.0
  const transparent = params.transparent ?? false
  const depthWrite = params.depthWrite ?? !transparent

  return new THREE.MeshPhysicalMaterial({
    ...params,
    emissive,
    emissiveIntensity: params.emissiveIntensity ?? 0.0,
    envMapIntensity,
    opacity,
    transparent,
    depthWrite,
    userData: {
      ...params.userData,
      baseColorHex: params.color,
      baseEmissiveHex: emissive,
      baseRoughness: params.roughness,
      baseEnvMapIntensity: envMapIntensity,
      baseOpacity: opacity,
      baseTransparent: transparent,
      baseDepthWrite: depthWrite,
    },
  })
}

export function makeGlazingPartMat(
  color: number,
  opacity = 0.24,
  emissive = 0x000000,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.1,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    ior: 1.52,
    reflectivity: 0.96,
    specularIntensity: 1.0,
    envMapIntensity: 1.85,
    emissive,
    emissiveIntensity: 0.0,
    transparent: true,
    opacity,
    depthWrite: false,
    userData: {
      baseColorHex: color,
      baseEmissiveHex: emissive,
      baseRoughness: 0.04,
      baseEnvMapIntensity: 1.85,
      baseOpacity: opacity,
      baseTransparent: true,
      baseDepthWrite: false,
    },
  })
}

interface PaintPresetSpec {
  color: number
  metalness: number
  roughness: number
  clearcoat: number
  clearcoatRoughness: number
  envMapIntensity: number
}

const PAINT_PRESET_SPECS: Record<PaintFinishPreset, PaintPresetSpec> = {
  cobalt_steel_metallic: {
    color: 0x1b3352,
    metalness: 0.8,
    roughness: 0.19,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.65,
  },
  stealth_slate_metallic: {
    color: 0x202938,
    metalness: 0.82,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.6,
  },
  satin_graphite_matte: {
    color: 0x2c323b,
    metalness: 0.54,
    roughness: 0.42,
    clearcoat: 0.24,
    clearcoatRoughness: 0.36,
    envMapIntensity: 1.2,
  },
  obsidian_clearcoat: {
    color: 0x10141b,
    metalness: 0.74,
    roughness: 0.13,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    envMapIntensity: 1.75,
  },
  arctic_titanium_pearl: {
    color: 0x526074,
    metalness: 0.76,
    roughness: 0.17,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.7,
  },
  desert_bronze_metallic: {
    color: 0x4c3c2d,
    metalness: 0.78,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.6,
  },
}

export function makeClearcoatBodyPaintMat(
  paintPreset: PaintFinishPreset = 'cobalt_steel_metallic',
  opts?: { transparent?: boolean; opacity?: number; side?: THREE.Side },
): THREE.MeshPhysicalMaterial {
  const spec = PAINT_PRESET_SPECS[paintPreset] ?? PAINT_PRESET_SPECS.cobalt_steel_metallic
  const transparent = opts?.transparent ?? false
  const opacity = opts?.opacity ?? 1.0
  return makePhysicalPartMat({
    color: spec.color,
    metalness: spec.metalness,
    roughness: spec.roughness,
    clearcoat: spec.clearcoat,
    clearcoatRoughness: spec.clearcoatRoughness,
    ior: 1.5,
    reflectivity: 0.94,
    sheen: 0.12,
    sheenRoughness: 0.4,
    envMapIntensity: spec.envMapIntensity,
    transparent,
    opacity,
    depthWrite: !transparent,
    side: opts?.side ?? THREE.FrontSide,
  })
}

export function makeSatinCladdingMat(
  opts?: { transparent?: boolean; opacity?: number; side?: THREE.Side },
): THREE.MeshPhysicalMaterial {
  const transparent = opts?.transparent ?? false
  const opacity = opts?.opacity ?? 1.0
  return makePhysicalPartMat({
    color: 0x16191f,
    metalness: 0.08,
    roughness: 0.72,
    clearcoat: 0.08,
    clearcoatRoughness: 0.65,
    envMapIntensity: 0.78,
    transparent,
    opacity,
    depthWrite: !transparent,
    side: opts?.side ?? THREE.FrontSide,
  })
}

export function makeCastAluminumMat(color = 0x8b95a5): THREE.MeshPhysicalMaterial {
  return makePhysicalPartMat({
    color,
    metalness: 0.88,
    roughness: 0.36,
    clearcoat: 0.06,
    clearcoatRoughness: 0.38,
    envMapIntensity: 1.38,
  })
}

export function makeMachinedBilletSteelMat(color = 0xb8c2cf): THREE.MeshPhysicalMaterial {
  return makePhysicalPartMat({
    color,
    metalness: 0.96,
    roughness: 0.16,
    clearcoat: 0.18,
    clearcoatRoughness: 0.12,
    anisotropy: 0.45,
    envMapIntensity: 1.65,
  })
}

export function makeBrushedCopperBusbarMat(): THREE.MeshPhysicalMaterial {
  return makePhysicalPartMat({
    color: 0xc8743a,
    metalness: 0.95,
    roughness: 0.22,
    anisotropy: 0.5,
    envMapIntensity: 1.55,
  })
}

export function makeHvOrangeSheathMat(): THREE.MeshPhysicalMaterial {
  return makePhysicalPartMat({
    color: 0xe85d1a,
    metalness: 0.06,
    roughness: 0.42,
    clearcoat: 0.32,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.95,
  })
}

export function makeEpdmTireRubberMat(): THREE.MeshPhysicalMaterial {
  return makePhysicalPartMat({
    color: 0x15171b,
    metalness: 0.02,
    roughness: 0.88,
    sheen: 0.12,
    sheenRoughness: 0.85,
    envMapIntensity: 0.45,
  })
}

export function makeCarbonCompositeMat(): THREE.MeshPhysicalMaterial {
  return makePhysicalPartMat({
    color: 0x1c2028,
    metalness: 0.22,
    roughness: 0.38,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.15,
  })
}

export function makeAutomotiveGlassMat(
  opacity = 0.3,
  side: THREE.Side = THREE.DoubleSide,
): THREE.MeshPhysicalMaterial {
  return makePhysicalPartMat({
    color: 0x0a111a,
    metalness: 0.08,
    roughness: 0.03,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.52,
    reflectivity: 0.96,
    specularIntensity: 1.0,
    envMapIntensity: 1.95,
    transparent: true,
    opacity,
    depthWrite: false,
    side,
  })
}

export interface EngineeringMaterialLibrary {
  bodyPaint: THREE.MeshPhysicalMaterial
  satinCladding: THREE.MeshPhysicalMaterial
  castAluminum: THREE.MeshPhysicalMaterial
  machinedSteel: THREE.MeshPhysicalMaterial
  brushedCopper: THREE.MeshPhysicalMaterial
  hvOrangeSheath: THREE.MeshPhysicalMaterial
  epdmRubber: THREE.MeshPhysicalMaterial
  carbonComposite: THREE.MeshPhysicalMaterial
  tintedGlass: THREE.MeshPhysicalMaterial
  allMaterials: THREE.Material[]
}

export function createEngineeringMaterialLibrary(
  paintPreset: PaintFinishPreset = 'cobalt_steel_metallic',
): EngineeringMaterialLibrary {
  const bodyPaint = makeClearcoatBodyPaintMat(paintPreset)
  const satinCladding = makeSatinCladdingMat()
  const castAluminum = makeCastAluminumMat()
  const machinedSteel = makeMachinedBilletSteelMat()
  const brushedCopper = makeBrushedCopperBusbarMat()
  const hvOrangeSheath = makeHvOrangeSheathMat()
  const epdmRubber = makeEpdmTireRubberMat()
  const carbonComposite = makeCarbonCompositeMat()
  const tintedGlass = makeAutomotiveGlassMat()

  return {
    bodyPaint,
    satinCladding,
    castAluminum,
    machinedSteel,
    brushedCopper,
    hvOrangeSheath,
    epdmRubber,
    carbonComposite,
    tintedGlass,
    allMaterials: [
      bodyPaint,
      satinCladding,
      castAluminum,
      machinedSteel,
      brushedCopper,
      hvOrangeSheath,
      epdmRubber,
      carbonComposite,
      tintedGlass,
    ],
  }
}

export interface ShellMaterialPalette {
  paintMat: THREE.MeshPhysicalMaterial
  glassMat: THREE.MeshPhysicalMaterial
  claddingMat: THREE.MeshPhysicalMaterial
  brightTrimMat: THREE.MeshPhysicalMaterial
  drlMat: THREE.MeshStandardMaterial
  tailMat: THREE.MeshStandardMaterial
  amberLampMat: THREE.MeshStandardMaterial
  allMaterials: THREE.MeshStandardMaterial[]
}

export function createShellMaterialPalette(
  paintPreset: PaintFinishPreset = 'cobalt_steel_metallic',
): ShellMaterialPalette {
  const paintMat = makeClearcoatBodyPaintMat(paintPreset, {
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
  })
  paintMat.userData = { ...paintMat.userData, shellLayer: 'lower', opacityScale: 1.0 }

  const glassMat = makeAutomotiveGlassMat(0.3, THREE.DoubleSide)
  glassMat.userData = { ...glassMat.userData, shellLayer: 'upper', opacityScale: 1.32 }

  const claddingMat = makeSatinCladdingMat({
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
  })
  claddingMat.userData = { ...claddingMat.userData, shellLayer: 'trim', opacityScale: 1.75 }

  const brightTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0x8e99aa,
    metalness: 0.94,
    roughness: 0.18,
    clearcoat: 0.45,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.6,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    side: THREE.DoubleSide,
    userData: { shellLayer: 'trim', opacityScale: 1.95 },
  })

  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    emissive: 0xdbeafe,
    emissiveIntensity: 1.35,
    roughness: 0.1,
    metalness: 0.08,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    userData: { shellLayer: 'lamp', opacityScale: 4.5 },
  })

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xfca5a5,
    emissive: 0xdc2626,
    emissiveIntensity: 1.4,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    userData: { shellLayer: 'lamp', opacityScale: 4.5 },
  })

  const amberLampMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xd99026,
    emissiveIntensity: 1.15,
    roughness: 0.16,
    metalness: 0.15,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    userData: { shellLayer: 'lamp', opacityScale: 4.2 },
  })

  return {
    paintMat,
    glassMat,
    claddingMat,
    brightTrimMat,
    drlMat,
    tailMat,
    amberLampMat,
    allMaterials: [
      paintMat,
      glassMat,
      claddingMat,
      brightTrimMat,
      drlMat,
      tailMat,
      amberLampMat,
    ],
  }
}
