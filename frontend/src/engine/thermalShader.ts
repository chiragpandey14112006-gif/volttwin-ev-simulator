import * as THREE from 'three'

export type CoolantFlowVariant = 'cold' | 'hot'

export interface ThermalScaleStop {
  norm: number
  tempC: number
  rgb: readonly [number, number, number]
  hex: string
  label: string
}

/**
 * Calibrated 6-stop scientific FLIR Ironbow temperature scale (20 C .. 65 C).
 * Shared between WebGL fragment shaders, CPU PBR heatmap tinting, and UI legends.
 */
export const THERMAL_IRONBOW_STOPS: readonly ThermalScaleStop[] = [
  { norm: 0.0, tempC: 20, rgb: [0.078, 0.063, 0.22], hex: '#141038', label: '20°C' },
  { norm: 0.25, tempC: 30, rgb: [0.353, 0.094, 0.431], hex: '#5a186e', label: '30°C' },
  { norm: 0.5, tempC: 40, rgb: [0.675, 0.141, 0.369], hex: '#ac245e', label: '40°C' },
  { norm: 0.72, tempC: 50, rgb: [0.871, 0.369, 0.102], hex: '#de5e1a', label: '50°C' },
  { norm: 0.88, tempC: 58, rgb: [0.949, 0.663, 0.094], hex: '#f2a918', label: '58°C' },
  { norm: 1.0, tempC: 65, rgb: [1.0, 0.949, 0.698], hex: '#fff2b2', label: '65°C+' },
]

export const THERMAL_IRONBOW_CSS_GRADIENT = `linear-gradient(90deg, ${THERMAL_IRONBOW_STOPS.map(
  (s) => `${s.hex} ${Math.round(s.norm * 100)}%`,
).join(', ')})`

const THERMAL_VERTEX_SHADER = `
#include <clipping_planes_pars_vertex>

varying vec3 vNormalWorld;
varying vec3 vWorldPos;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  vNormalWorld = normalize(mat3(modelMatrix) * normal);
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}
`

const THERMAL_FRAGMENT_SHADER = `
#include <clipping_planes_pars_fragment>

uniform float uTemp;
uniform float uTime;
uniform float uFaultIntensity;
uniform float uSelected;
uniform float uHovered;
uniform float uHealthMode;
uniform float uThermalOverlay;
uniform vec3 uHealthColor;
uniform float uDimmed;

varying vec3 vNormalWorld;
varying vec3 vWorldPos;
varying vec2 vUv;

vec3 temperatureToIronbow(float tempC) {
  vec3 c0 = vec3(0.078, 0.063, 0.220);
  vec3 c1 = vec3(0.353, 0.094, 0.431);
  vec3 c2 = vec3(0.675, 0.141, 0.369);
  vec3 c3 = vec3(0.871, 0.369, 0.102);
  vec3 c4 = vec3(0.949, 0.663, 0.094);
  vec3 c5 = vec3(1.000, 0.949, 0.698);

  if (tempC <= 20.0) {
    return c0;
  } else if (tempC <= 30.0) {
    return mix(c0, c1, smoothstep(20.0, 30.0, tempC));
  } else if (tempC <= 40.0) {
    return mix(c1, c2, smoothstep(30.0, 40.0, tempC));
  } else if (tempC <= 50.0) {
    return mix(c2, c3, smoothstep(40.0, 50.0, tempC));
  } else if (tempC <= 58.0) {
    return mix(c3, c4, smoothstep(50.0, 58.0, tempC));
  } else if (tempC <= 65.0) {
    return mix(c4, c5, smoothstep(58.0, 65.0, tempC));
  }
  return c5;
}

void main() {
  #include <clipping_planes_fragment>

  vec3 thermalColor = temperatureToIronbow(uTemp);
  vec3 neutralCadColor = vec3(0.245, 0.285, 0.340);
  vec3 thermalOrCad = mix(neutralCadColor, thermalColor, clamp(uThermalOverlay, 0.0, 1.0));
  vec3 baseColor = mix(thermalOrCad, uHealthColor, uHealthMode);

  vec3 normal = normalize(vNormalWorld);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  vec3 keyDir = normalize(vec3(0.45, 0.85, 0.38));
  vec3 fillDir = normalize(vec3(-0.6, 0.35, -0.5));

  float keyLight = max(dot(normal, keyDir), 0.0);
  float fillLight = max(dot(normal, fillDir), 0.0);
  float shade = 0.54 + 0.32 * keyLight + 0.14 * fillLight;

  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 3.0);
  float cellSeam = smoothstep(0.06, 0.14, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
  float seamDarken = mix(0.74, 1.0, cellSeam);

  // Subtle fault border indicator without cartoonish bloom or pulsing glow
  float faultTint = mix(0.0, clamp(uFaultIntensity, 0.0, 1.0) * 0.14, uHealthMode);
  vec3 finalColor = baseColor * shade * seamDarken + vec3(0.85, 0.22, 0.18) * faultTint;

  float rimHighlight = clamp(max(uSelected * 0.65, uHovered * 0.90), 0.0, 1.0);
  finalColor = mix(finalColor, vec3(0.78, 0.88, 0.98), 0.32 * rimHighlight * (0.25 + 0.75 * fresnel));

  float alpha = mix(1.0, 0.14, clamp(uDimmed, 0.0, 1.0));
  gl_FragColor = vec4(finalColor, alpha);
}
`

const FLOW_VERTEX_SHADER = `
#include <clipping_planes_pars_vertex>

varying vec2 vUv;

void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}
`

const FLOW_FRAGMENT_SHADER = `
#include <clipping_planes_pars_fragment>

uniform float uPhase;
uniform float uIntensity;
uniform float uIsRegen;
uniform float uDimmed;
uniform vec3 uBaseColor;
uniform vec3 uPeakColor;

varying vec2 vUv;

void main() {
  #include <clipping_planes_fragment>

  float dimMask = mix(1.0, 0.12, clamp(uDimmed, 0.0, 1.0));
  float flowStrength = clamp(uIntensity, 0.0, 1.0);
  if (flowStrength < 0.01) {
    gl_FragColor = vec4(uBaseColor, 0.08 * dimMask);
    return;
  }

  float wave = fract(vUv.x * 6.0 - uPhase);
  float forwardWave = mix(wave, 1.0 - wave, step(0.5, uIsRegen));
  float tail = smoothstep(0.10, 0.78, forwardWave);
  float head = 1.0 - smoothstep(0.78, 0.96, forwardWave);
  float packet = tail * head;
  float coreTip = smoothstep(0.60, 0.80, forwardWave) * head;

  vec3 regenBase = vec3(0.18, 0.65, 0.74);
  vec3 regenPeak = vec3(0.32, 0.78, 0.64);

  vec3 activeBase = mix(uBaseColor, regenBase, uIsRegen);
  vec3 activePeak = mix(uPeakColor, regenPeak, uIsRegen);
  vec3 color = mix(activeBase, activePeak, clamp(packet * 0.70 + coreTip * 0.35, 0.0, 1.0));

  float alpha = (0.12 + 0.72 * packet) * (0.36 + 0.64 * flowStrength) * dimMask;
  gl_FragColor = vec4(color, alpha);
}
`

const GRID_VERTEX_SHADER = `
varying vec3 vWorldPos;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`

const GRID_FRAGMENT_SHADER = `
uniform vec3 uSurfaceTint;
uniform float uTintMix;
uniform float uRoadScrollX;
uniform float uRoadEnabled;

varying vec3 vWorldPos;

float gridLine(vec2 coord, float spacing, float width) {
  vec2 scaled = coord / spacing;
  vec2 deriv = fwidth(scaled);
  vec2 grid = abs(fract(scaled - 0.5) - 0.5) / max(deriv, vec2(0.0001));
  float line = min(grid.x, grid.y);
  return 1.0 - min(line / width, 1.0);
}

float axisTickLine(float coord, float spacing, float width) {
  float scaled = coord / spacing;
  float deriv = max(fwidth(scaled), 0.0001);
  float distToLine = abs(fract(scaled - 0.5) - 0.5) / deriv;
  return 1.0 - min(distToLine / width, 1.0);
}

void main() {
  float dist = length(vWorldPos.xz);
  float radialFade = 1.0 - smoothstep(4.5, 11.2, dist);
  if (radialFade <= 0.005) {
    discard;
  }

  vec2 roadCoord = vec2(vWorldPos.x + uRoadScrollX * uRoadEnabled, vWorldPos.z);
  float minor = gridLine(roadCoord, 0.5, 0.95);
  float major = gridLine(roadCoord, 1.0, 1.25);

  float tickX05 = axisTickLine(roadCoord.x, 0.5, 1.1) * (1.0 - smoothstep(0.035, 0.065, abs(vWorldPos.z)));
  float tickX10 = axisTickLine(roadCoord.x, 1.0, 1.35) * (1.0 - smoothstep(0.075, 0.115, abs(vWorldPos.z)));
  float tickZ05 = axisTickLine(vWorldPos.z, 0.5, 1.1) * (1.0 - smoothstep(0.035, 0.065, abs(vWorldPos.x)));
  float tickZ10 = axisTickLine(vWorldPos.z, 1.0, 1.35) * (1.0 - smoothstep(0.075, 0.115, abs(vWorldPos.x)));
  float calTicks = max(max(tickX05, tickX10), max(tickZ05, tickZ10));

  float turntableVisibility = 1.0 - 0.72 * uRoadEnabled;
  float outerRing = (1.0 - smoothstep(0.008, 0.022, abs(dist - 3.35))) * turntableVisibility;
  float innerRing = (1.0 - smoothstep(0.006, 0.018, abs(dist - 2.65))) * turntableVisibility;
  float angle = atan(vWorldPos.z, vWorldPos.x + 1e-6);
  float degStep = 6.2831853 / 24.0;
  float anglePhase = abs(fract(angle / degStep + 0.5) - 0.5) * degStep * dist;
  float angleTick = (1.0 - smoothstep(0.006, 0.018, anglePhase)) *
    smoothstep(3.18, 3.22, dist) * (1.0 - smoothstep(3.33, 3.37, dist)) * turntableVisibility;

  // Neutral automotive design-studio slate lines (zero neon floor glow)
  vec3 minorColor = mix(vec3(0.115, 0.128, 0.148), uSurfaceTint * 0.34, uTintMix);
  vec3 majorColor = mix(vec3(0.185, 0.205, 0.238), uSurfaceTint * 0.72, uTintMix);
  vec3 axisNeutral = vec3(0.320, 0.390, 0.480);
  vec3 datumTick = vec3(0.420, 0.400, 0.340);

  float absZ = abs(vWorldPos.z);
  float laneMask = (1.0 - smoothstep(1.36, 1.44, absZ)) * uRoadEnabled;
  float edgeRail = (1.0 - smoothstep(0.012, 0.032, abs(absZ - 1.36))) * uRoadEnabled;
  float shoulderRail = (1.0 - smoothstep(0.008, 0.024, abs(absZ - 1.62))) * uRoadEnabled;

  float dashPhase = fract((vWorldPos.x + uRoadScrollX) / 2.2);
  float dashFill = step(0.45, dashPhase);
  float centerDash = (1.0 - smoothstep(0.010, 0.028, absZ)) * dashFill * uRoadEnabled;
  float staticCenter = (1.0 - smoothstep(0.0, 0.018, absZ)) * (1.0 - uRoadEnabled);
  float staticCross = (1.0 - smoothstep(0.0, 0.015, abs(vWorldPos.x))) * (1.0 - uRoadEnabled);

  vec3 tarmacTint = mix(vec3(0.068, 0.075, 0.088), uSurfaceTint * 0.16, uTintMix * 0.55);
  vec3 lineColor = mix(minorColor, majorColor, major);
  lineColor = mix(lineColor, mix(majorColor, axisNeutral, 0.45), calTicks);
  lineColor = mix(lineColor, mix(majorColor, datumTick, 0.35), max(outerRing, angleTick));
  lineColor = mix(lineColor, majorColor, innerRing * 0.65);
  lineColor = mix(lineColor, axisNeutral, staticCenter * 0.42);
  lineColor = mix(lineColor, majorColor, staticCross * 0.52);
  lineColor = mix(lineColor, vec3(0.24, 0.27, 0.32), edgeRail * 0.85);
  lineColor = mix(lineColor, vec3(0.17, 0.19, 0.23), shoulderRail * 0.65);
  lineColor = mix(lineColor, mix(vec3(0.28, 0.32, 0.38), axisNeutral, 0.35), centerDash * 0.82);

  float gridAlpha = max(minor * 0.22, major * 0.46);
  float calAlpha = max(max(calTicks * 0.40, outerRing * 0.36), max(innerRing * 0.22, angleTick * 0.34));
  float roadAlpha = max(max(laneMask * 0.20, edgeRail * 0.44), max(shoulderRail * 0.26, centerDash * 0.40));
  float axisAlpha = max(staticCenter * 0.22, staticCross * 0.16);
  float alpha = max(max(gridAlpha, calAlpha), max(roadAlpha, axisAlpha)) * radialFade;

  vec3 outColor = mix(lineColor, tarmacTint, laneMask * (1.0 - max(gridAlpha, max(edgeRail, centerDash))) * 0.72);
  gl_FragColor = vec4(outColor, alpha);
}
`

const IRONBOW_COLORS = THERMAL_IRONBOW_STOPS.map(
  (s) => new THREE.Color(s.rgb[0], s.rgb[1], s.rgb[2]),
)
const TMP_BASE_COLOR = new THREE.Color()
const TMP_HEAT_COLOR = new THREE.Color()

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / Math.max(edge1 - edge0, 1e-5), 0.0), 1.0)
  return t * t * (3.0 - 2.0 * t)
}

/**
 * Evaluates the exact 6-stop scientific FLIR Ironbow scale defined in THERMAL_FRAGMENT_SHADER
 * for a normalized heat factor in [0, 1].
 */
export function sampleThermalHeatmapByNorm(
  heatNorm: number,
  outColor: THREE.Color = new THREE.Color(),
): THREE.Color {
  const t = Math.min(Math.max(heatNorm, 0.0), 1.0)
  for (let i = 0; i < THERMAL_IRONBOW_STOPS.length - 1; i++) {
    const a = THERMAL_IRONBOW_STOPS[i]
    const b = THERMAL_IRONBOW_STOPS[i + 1]
    if (t <= b.norm) {
      return outColor
        .copy(IRONBOW_COLORS[i])
        .lerp(IRONBOW_COLORS[i + 1], smoothstep01(a.norm, b.norm, t))
    }
  }
  return outColor.copy(IRONBOW_COLORS[IRONBOW_COLORS.length - 1])
}

export function computeThermalHeatNorm(
  tempC: number,
  onsetTempC: number,
  criticalTempC: number,
): number {
  return smoothstep01(onsetTempC, criticalTempC, tempC)
}

export interface ThermalTintOptions {
  onsetTempC: number
  criticalTempC: number
  maxAlbedoMix: number
  maxEmissive: number
  coolBaselineMix?: number
  simTimeS?: number
  baseColorHex?: number
  baseEmissiveHex?: number
}

/**
 * Applies restrained FLIR ironbow thermal tinting onto a standard hardware PBR material
 * while preserving metallic surface detail and avoiding cartoonish bloom.
 */
export function applySubtleThermalHeatmapTint(
  mat: THREE.MeshStandardMaterial,
  tempC: number,
  opts: ThermalTintOptions,
): void {
  const baseHex =
    opts.baseColorHex ??
    (typeof mat.userData.baseColorHex === 'number' ? mat.userData.baseColorHex : 0x64748b)
  const baseEmissiveHex =
    opts.baseEmissiveHex ??
    (typeof mat.userData.baseEmissiveHex === 'number' ? mat.userData.baseEmissiveHex : 0x000000)

  const heatNorm = computeThermalHeatNorm(tempC, opts.onsetTempC, opts.criticalTempC)
  sampleThermalHeatmapByNorm(heatNorm, TMP_HEAT_COLOR)

  TMP_BASE_COLOR.setHex(baseHex)
  const coolBase = opts.coolBaselineMix ?? 0.0
  const albedoMix = Math.min(coolBase + heatNorm * opts.maxAlbedoMix, 0.85)
  mat.color.copy(TMP_BASE_COLOR).lerp(TMP_HEAT_COLOR, albedoMix)

  if (heatNorm > 0.02) {
    mat.emissive.copy(TMP_HEAT_COLOR)
    mat.emissiveIntensity = Math.min(0.28, 0.02 + heatNorm * Math.min(opts.maxEmissive, 0.28))
  } else {
    mat.emissive.setHex(baseEmissiveHex)
    mat.emissiveIntensity = baseEmissiveHex ? 0.06 : 0.0
  }
}

export function createThermalModuleMaterial(initialTempC = 25.0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: THERMAL_VERTEX_SHADER,
    fragmentShader: THERMAL_FRAGMENT_SHADER,
    transparent: true,
    clipping: true,
    userData: { shaderKind: 'thermal_module' },
    uniforms: {
      uTemp: { value: initialTempC },
      uTime: { value: 0.0 },
      uFaultIntensity: { value: 0.0 },
      uSelected: { value: 0.0 },
      uHovered: { value: 0.0 },
      uHealthMode: { value: 0.0 },
      uThermalOverlay: { value: 1.0 },
      uHealthColor: { value: new THREE.Color(0x3b82f6) },
      uDimmed: { value: 0.0 },
    },
  })
}

export function createEnergyFlowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FLOW_VERTEX_SHADER,
    fragmentShader: FLOW_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    clipping: true,
    blending: THREE.AdditiveBlending,
    userData: { shaderKind: 'energy_flow' },
    uniforms: {
      uPhase: { value: 0.0 },
      uIntensity: { value: 0.0 },
      uIsRegen: { value: 0.0 },
      uDimmed: { value: 0.0 },
      uBaseColor: { value: new THREE.Color(0xd97706) },
      uPeakColor: { value: new THREE.Color(0xfde68a) },
    },
  })
}

export function createCoolantFlowMaterial(variant: CoolantFlowVariant = 'cold'): THREE.ShaderMaterial {
  const isHot = variant === 'hot'
  return new THREE.ShaderMaterial({
    vertexShader: FLOW_VERTEX_SHADER,
    fragmentShader: FLOW_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    clipping: true,
    blending: THREE.AdditiveBlending,
    userData: { shaderKind: 'coolant_flow', flowVariant: variant },
    uniforms: {
      uPhase: { value: 0.0 },
      uIntensity: { value: 0.45 },
      uIsRegen: { value: 0.0 },
      uDimmed: { value: 0.0 },
      uBaseColor: { value: new THREE.Color(isHot ? 0xd97706 : 0x3b82f6) },
      uPeakColor: { value: new THREE.Color(isHot ? 0xfcd34d : 0x93c5fd) },
    },
  })
}

export function createCadGridMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: GRID_VERTEX_SHADER,
    fragmentShader: GRID_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uSurfaceTint: { value: new THREE.Color(0x4b5563) },
      uTintMix: { value: 0.06 },
      uRoadScrollX: { value: 0.0 },
      uRoadEnabled: { value: 1.0 },
    },
  })
}
