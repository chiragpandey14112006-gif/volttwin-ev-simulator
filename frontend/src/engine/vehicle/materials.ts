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

export function makeGlazingPartMat(
  color: number,
  opacity = 0.24,
  emissive = 0x000000,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.16,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    ior: 1.52,
    reflectivity: 0.92,
    envMapIntensity: 1.6,
    emissive,
    emissiveIntensity: 0.0,
    transparent: true,
    opacity,
    depthWrite: false,
    userData: {
      baseColorHex: color,
      baseEmissiveHex: emissive,
      baseRoughness: 0.08,
      baseEnvMapIntensity: 1.6,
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
    metalness: 0.78,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.6,
  },
  stealth_slate_metallic: {
    color: 0x202938,
    metalness: 0.8,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.55,
  },
  satin_graphite_matte: {
    color: 0x2f3640,
    metalness: 0.52,
    roughness: 0.44,
    clearcoat: 0.28,
    clearcoatRoughness: 0.34,
    envMapIntensity: 1.2,
  },
  obsidian_clearcoat: {
    color: 0x10141c,
    metalness: 0.72,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.7,
  },
  arctic_titanium_pearl: {
    color: 0x4c5a6e,
    metalness: 0.74,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.65,
  },
  desert_bronze_metallic: {
    color: 0x4a3b2c,
    metalness: 0.76,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.55,
  },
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
  const paintSpec = PAINT_PRESET_SPECS[paintPreset] ?? PAINT_PRESET_SPECS.cobalt_steel_metallic
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintSpec.color,
    metalness: paintSpec.metalness,
    roughness: paintSpec.roughness,
    clearcoat: paintSpec.clearcoat,
    clearcoatRoughness: paintSpec.clearcoatRoughness,
    ior: 1.5,
    reflectivity: 0.92,
    envMapIntensity: paintSpec.envMapIntensity,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
    userData: { shellLayer: 'lower', opacityScale: 1.0 },
  })

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x091320,
    metalness: 0.12,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    ior: 1.52,
    reflectivity: 0.96,
    specularIntensity: 1.0,
    envMapIntensity: 1.9,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
    userData: { shellLayer: 'upper', opacityScale: 1.32 },
  })

  const claddingMat = new THREE.MeshPhysicalMaterial({
    color: 0x141820,
    metalness: 0.22,
    roughness: 0.68,
    clearcoat: 0.12,
    envMapIntensity: 0.85,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    side: THREE.DoubleSide,
    userData: { shellLayer: 'trim', opacityScale: 1.75 },
  })

  const brightTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0x7b8798,
    metalness: 0.92,
    roughness: 0.22,
    clearcoat: 0.4,
    envMapIntensity: 1.5,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    side: THREE.DoubleSide,
    userData: { shellLayer: 'trim', opacityScale: 1.95 },
  })

  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.45,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    userData: { shellLayer: 'lamp', opacityScale: 4.5 },
  })

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xfca5a5,
    emissive: 0xef4444,
    emissiveIntensity: 1.45,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    userData: { shellLayer: 'lamp', opacityScale: 4.5 },
  })

  const amberLampMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xe59a2b,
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
