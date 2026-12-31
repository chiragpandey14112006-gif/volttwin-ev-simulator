import * as THREE from 'three'

export type CoolantFlowVariant = 'cold' | 'hot'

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

vec3 temperatureToColor(float tempC) {
  vec3 cCold = vec3(0.055, 0.647, 0.914);
  vec3 cNominal = vec3(0.220, 0.741, 0.973);
  vec3 cTealGold = vec3(0.560, 0.675, 0.320);
  vec3 cAmber = vec3(0.961, 0.620, 0.043);
  vec3 cCritical = vec3(0.937, 0.267, 0.267);

  if (tempC <= 22.0) {
    return cCold;
  } else if (tempC <= 30.0) {
    return mix(cCold, cNominal, smoothstep(22.0, 30.0, tempC));
  } else if (tempC <= 38.0) {
    return mix(cNominal, cTealGold, smoothstep(30.0, 38.0, tempC));
  } else if (tempC <= 48.0) {
    return mix(cTealGold, cAmber, smoothstep(38.0, 48.0, tempC));
  } else if (tempC <= 60.0) {
    return mix(cAmber, cCritical, smoothstep(48.0, 60.0, tempC));
  }
  return cCritical;
}

void main() {
  #include <clipping_planes_fragment>

  vec3 thermalColor = temperatureToColor(uTemp);
  vec3 neutralCadColor = vec3(0.235, 0.282, 0.349);
  vec3 thermalOrCad = mix(neutralCadColor, thermalColor, clamp(uThermalOverlay, 0.0, 1.0));
  vec3 baseColor = mix(thermalOrCad, uHealthColor, uHealthMode);

  vec3 normal = normalize(vNormalWorld);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  vec3 keyDir = normalize(vec3(0.45, 0.82, 0.35));
  vec3 fillDir = normalize(vec3(-0.6, 0.35, -0.5));

  float keyLight = max(dot(normal, keyDir), 0.0);
  float fillLight = max(dot(normal, fillDir), 0.0);
  float shade = 0.48 + 0.38 * keyLight + 0.14 * fillLight;

  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.8);
  vec3 rim = baseColor * (0.28 * fresnel);

  float overCrit = smoothstep(52.0, 56.0, uTemp) * clamp(uThermalOverlay, 0.0, 1.0);
  float pulseWave = 0.5 + 0.5 * sin(uTime * 5.8);
  float pulseStrength = mix(overCrit, uFaultIntensity, uHealthMode) * (0.18 + 0.14 * clamp(uFaultIntensity, 0.0, 1.0));
  vec3 thermalPulse = vec3(0.937, 0.267, 0.267) * (pulseWave * pulseStrength);

  float cellSeam = smoothstep(0.06, 0.14, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
  float seamDarken = mix(0.76, 1.0, cellSeam);

  vec3 finalColor = baseColor * shade * seamDarken + rim + thermalPulse;
  float rimHighlight = clamp(max(uSelected * 0.65, uHovered * 0.95), 0.0, 1.0);
  finalColor = mix(finalColor, vec3(0.76, 0.93, 1.0), 0.34 * rimHighlight * fresnel);

  float alpha = mix(1.0, 0.12, clamp(uDimmed, 0.0, 1.0));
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
    gl_FragColor = vec4(uBaseColor, 0.10 * dimMask);
    return;
  }

  float wave = fract(vUv.x * 6.0 - uPhase);
  float forwardWave = mix(wave, 1.0 - wave, step(0.5, uIsRegen));
  float tail = smoothstep(0.10, 0.78, forwardWave);
  float head = 1.0 - smoothstep(0.78, 0.96, forwardWave);
  float packet = tail * head;
  float coreTip = smoothstep(0.60, 0.80, forwardWave) * head;

  vec3 regenBase = vec3(0.133, 0.827, 0.933);
  vec3 regenPeak = vec3(0.063, 0.725, 0.506);

  vec3 activeBase = mix(uBaseColor, regenBase, uIsRegen);
  vec3 activePeak = mix(uPeakColor, regenPeak, uIsRegen);
  vec3 color = mix(activeBase, activePeak, clamp(packet * 0.75 + coreTip * 0.45, 0.0, 1.0));

  float alpha = (0.14 + 0.82 * packet) * (0.38 + 0.62 * flowStrength) * dimMask;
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
  float radialFade = 1.0 - smoothstep(4.2, 11.0, dist);
  if (radialFade <= 0.005) {
    discard;
  }

  vec2 roadCoord = vec2(vWorldPos.x + uRoadScrollX * uRoadEnabled, vWorldPos.z);
  float minor = gridLine(roadCoord, 0.5, 1.0);
  float major = gridLine(roadCoord, 1.0, 1.35);

  float tickX05 = axisTickLine(roadCoord.x, 0.5, 1.15) * (1.0 - smoothstep(0.035, 0.065, abs(vWorldPos.z)));
  float tickX10 = axisTickLine(roadCoord.x, 1.0, 1.45) * (1.0 - smoothstep(0.075, 0.115, abs(vWorldPos.z)));
  float tickZ05 = axisTickLine(vWorldPos.z, 0.5, 1.15) * (1.0 - smoothstep(0.035, 0.065, abs(vWorldPos.x)));
  float tickZ10 = axisTickLine(vWorldPos.z, 1.0, 1.45) * (1.0 - smoothstep(0.075, 0.115, abs(vWorldPos.x)));
  float calTicks = max(max(tickX05, tickX10), max(tickZ05, tickZ10));

  float turntableVisibility = 1.0 - 0.72 * uRoadEnabled;
  float outerRing = (1.0 - smoothstep(0.008, 0.022, abs(dist - 3.35))) * turntableVisibility;
  float innerRing = (1.0 - smoothstep(0.006, 0.018, abs(dist - 2.65))) * turntableVisibility;
  float angle = atan(vWorldPos.z, vWorldPos.x + 1e-6);
  float degStep = 6.2831853 / 24.0;
  float anglePhase = abs(fract(angle / degStep + 0.5) - 0.5) * degStep * dist;
  float angleTick = (1.0 - smoothstep(0.006, 0.018, anglePhase)) *
    smoothstep(3.16, 3.20, dist) * (1.0 - smoothstep(3.33, 3.37, dist)) * turntableVisibility;

  vec3 minorColor = mix(vec3(0.098, 0.118, 0.149), uSurfaceTint * 0.36, uTintMix);
  vec3 majorColor = mix(vec3(0.165, 0.200, 0.255), uSurfaceTint * 0.85, uTintMix);
  vec3 axisX = vec3(0.220, 0.741, 0.973);
  vec3 calAmber = vec3(0.898, 0.604, 0.169);

  float absZ = abs(vWorldPos.z);
  float laneMask = (1.0 - smoothstep(1.36, 1.44, absZ)) * uRoadEnabled;
  float edgeRail = (1.0 - smoothstep(0.012, 0.032, abs(absZ - 1.36))) * uRoadEnabled;
  float shoulderRail = (1.0 - smoothstep(0.008, 0.024, abs(absZ - 1.62))) * uRoadEnabled;

  float dashPhase = fract((vWorldPos.x + uRoadScrollX) / 2.2);
  float dashFill = step(0.45, dashPhase);
  float centerDash = (1.0 - smoothstep(0.010, 0.028, absZ)) * dashFill * uRoadEnabled;
  float staticCenter = (1.0 - smoothstep(0.0, 0.018, absZ)) * (1.0 - uRoadEnabled);
  float staticCross = (1.0 - smoothstep(0.0, 0.015, abs(vWorldPos.x))) * (1.0 - uRoadEnabled);

  vec3 tarmacTint = mix(vec3(0.055, 0.067, 0.086), uSurfaceTint * 0.18, uTintMix * 0.55);
  vec3 lineColor = mix(minorColor, majorColor, major);
  lineColor = mix(lineColor, mix(majorColor, axisX, 0.38), calTicks);
  lineColor = mix(lineColor, mix(majorColor, calAmber, 0.32), max(outerRing, angleTick));
  lineColor = mix(lineColor, majorColor, innerRing * 0.75);
  lineColor = mix(lineColor, axisX, staticCenter * 0.42);
  lineColor = mix(lineColor, majorColor, staticCross * 0.55);
  lineColor = mix(lineColor, vec3(0.24, 0.29, 0.37), edgeRail * 0.85);
  lineColor = mix(lineColor, vec3(0.16, 0.20, 0.26), shoulderRail * 0.65);
  lineColor = mix(lineColor, mix(vec3(0.28, 0.36, 0.45), axisX, 0.32), centerDash * 0.82);

  float gridAlpha = max(minor * 0.26, major * 0.58);
  float calAlpha = max(max(calTicks * 0.52, outerRing * 0.48), max(innerRing * 0.28, angleTick * 0.46));
  float roadAlpha = max(max(laneMask * 0.22, edgeRail * 0.52), max(shoulderRail * 0.30, centerDash * 0.48));
  float axisAlpha = max(staticCenter * 0.24, staticCross * 0.18);
  float alpha = max(max(gridAlpha, calAlpha), max(roadAlpha, axisAlpha)) * radialFade;

  vec3 outColor = mix(lineColor, tarmacTint, laneMask * (1.0 - max(gridAlpha, max(edgeRail, centerDash))) * 0.72);
  gl_FragColor = vec4(outColor, alpha);
}
`

const HEAT_COLD = new THREE.Color(0.055, 0.647, 0.914)
const HEAT_NOMINAL = new THREE.Color(0.22, 0.741, 0.973)
const HEAT_TEAL_GOLD = new THREE.Color(0.56, 0.675, 0.32)
const HEAT_AMBER = new THREE.Color(0.961, 0.62, 0.043)
const HEAT_CRITICAL = new THREE.Color(0.937, 0.267, 0.267)
const TMP_BASE_COLOR = new THREE.Color()
const TMP_HEAT_COLOR = new THREE.Color()

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / Math.max(edge1 - edge0, 1e-5), 0.0), 1.0)
  return t * t * (3.0 - 2.0 * t)
}

/**
 * Evaluates the exact 5-stop thermal heatmap spectrum defined in THERMAL_FRAGMENT_SHADER
 * for a normalized heat factor in [0, 1].
 */
export function sampleThermalHeatmapByNorm(
  heatNorm: number,
  outColor: THREE.Color = new THREE.Color(),
): THREE.Color {
  const t = Math.min(Math.max(heatNorm, 0.0), 1.0)
  if (t <= 0.21) {
    return outColor.copy(HEAT_COLD).lerp(HEAT_NOMINAL, smoothstep01(0.0, 0.21, t))
  }
  if (t <= 0.42) {
    return outColor.copy(HEAT_NOMINAL).lerp(HEAT_TEAL_GOLD, smoothstep01(0.21, 0.42, t))
  }
  if (t <= 0.68) {
    return outColor.copy(HEAT_TEAL_GOLD).lerp(HEAT_AMBER, smoothstep01(0.42, 0.68, t))
  }
  return outColor.copy(HEAT_AMBER).lerp(HEAT_CRITICAL, smoothstep01(0.68, 1.0, t))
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
 * Applies subtle physics-driven thermal heatmap tinting from the thermalShader spectrum
 * onto a standard hardware PBR material while preserving metallic surface detail.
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

  if (heatNorm > 0.015) {
    const overCrit = smoothstep01(0.76, 1.0, heatNorm)
    const pulse =
      opts.simTimeS !== undefined && overCrit > 0.01
        ? 1.0 + 0.18 * overCrit * Math.sin(opts.simTimeS * 5.8)
        : 1.0
    mat.emissive.copy(TMP_HEAT_COLOR)
    mat.emissiveIntensity = Math.min(1.0, (0.04 + heatNorm * opts.maxEmissive) * pulse)
  } else {
    mat.emissive.setHex(baseEmissiveHex)
    mat.emissiveIntensity = baseEmissiveHex ? 0.08 : 0.0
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
      uHealthColor: { value: new THREE.Color(0x38bdf8) },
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
      uBaseColor: { value: new THREE.Color(0xf59e0b) },
      uPeakColor: { value: new THREE.Color(0xfef3c7) },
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
      uBaseColor: { value: new THREE.Color(isHot ? 0xea580c : 0x0ea5e9) },
      uPeakColor: { value: new THREE.Color(isHot ? 0xfde047 : 0x7dd3fc) },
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
      uSurfaceTint: { value: new THREE.Color(0x38bdf8) },
      uTintMix: { value: 0.08 },
      uRoadScrollX: { value: 0.0 },
      uRoadEnabled: { value: 1.0 },
    },
  })
}
