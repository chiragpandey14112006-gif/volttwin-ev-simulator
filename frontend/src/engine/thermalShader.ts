import * as THREE from 'three'

const THERMAL_VERTEX_SHADER = `
varying vec3 vNormalWorld;
varying vec3 vWorldPos;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  vNormalWorld = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`

const THERMAL_FRAGMENT_SHADER = `
uniform float uTemp;
uniform float uTime;
uniform float uFaultIntensity;
uniform float uSelected;
uniform float uHealthMode;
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
  vec3 thermalColor = temperatureToColor(uTemp);
  vec3 baseColor = mix(thermalColor, uHealthColor, uHealthMode);

  vec3 normal = normalize(vNormalWorld);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  vec3 keyDir = normalize(vec3(0.45, 0.82, 0.35));
  vec3 fillDir = normalize(vec3(-0.6, 0.35, -0.5));

  float keyLight = max(dot(normal, keyDir), 0.0);
  float fillLight = max(dot(normal, fillDir), 0.0);
  float shade = 0.48 + 0.38 * keyLight + 0.14 * fillLight;

  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.8);
  vec3 rim = baseColor * (0.28 * fresnel);

  float overCrit = smoothstep(52.0, 56.0, uTemp);
  float pulseWave = 0.5 + 0.5 * sin(uTime * 5.8);
  float pulseStrength = mix(overCrit, uFaultIntensity, uHealthMode) * (0.18 + 0.14 * clamp(uFaultIntensity, 0.0, 1.0));
  vec3 thermalPulse = vec3(0.937, 0.267, 0.267) * (pulseWave * pulseStrength);

  float cellSeam = smoothstep(0.06, 0.14, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
  float seamDarken = mix(0.76, 1.0, cellSeam);

  vec3 finalColor = baseColor * shade * seamDarken + rim + thermalPulse;
  finalColor = mix(finalColor, vec3(0.902, 0.929, 0.953), 0.24 * uSelected * fresnel);

  float alpha = mix(1.0, 0.12, clamp(uDimmed, 0.0, 1.0));
  gl_FragColor = vec4(finalColor, alpha);
}
`

const FLOW_VERTEX_SHADER = `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const FLOW_FRAGMENT_SHADER = `
uniform float uPhase;
uniform float uIntensity;
uniform float uIsRegen;
uniform vec3 uBaseColor;
uniform vec3 uPeakColor;

varying vec2 vUv;

void main() {
  float flowStrength = clamp(uIntensity, 0.0, 1.0);
  if (flowStrength < 0.01) {
    gl_FragColor = vec4(uBaseColor, 0.10);
    return;
  }

  float wave = fract(vUv.x * 7.0 - uPhase);
  float packet = smoothstep(0.0, 0.18, wave) * (1.0 - smoothstep(0.32, 0.62, wave));

  vec3 regenBase = vec3(0.133, 0.827, 0.933);
  vec3 regenPeak = vec3(0.063, 0.725, 0.506);

  vec3 color = mix(
    mix(uBaseColor, uPeakColor, packet),
    mix(regenBase, regenPeak, packet),
    uIsRegen
  );

  float alpha = (0.18 + 0.78 * packet) * (0.35 + 0.65 * flowStrength);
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

  // Metric calibration ticks along studio X (0.5m / 1.0m) and Z axes
  float tickX05 = axisTickLine(roadCoord.x, 0.5, 1.15) * (1.0 - smoothstep(0.035, 0.065, abs(vWorldPos.z)));
  float tickX10 = axisTickLine(roadCoord.x, 1.0, 1.45) * (1.0 - smoothstep(0.075, 0.115, abs(vWorldPos.z)));
  float tickZ05 = axisTickLine(vWorldPos.z, 0.5, 1.15) * (1.0 - smoothstep(0.035, 0.065, abs(vWorldPos.x)));
  float tickZ10 = axisTickLine(vWorldPos.z, 1.0, 1.45) * (1.0 - smoothstep(0.075, 0.115, abs(vWorldPos.x)));
  float calTicks = max(max(tickX05, tickX10), max(tickZ05, tickZ10));

  // Studio turntable calibration rings (visible in static CAD inspect & subtly anchored)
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

export function createThermalModuleMaterial(initialTempC = 25.0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: THERMAL_VERTEX_SHADER,
    fragmentShader: THERMAL_FRAGMENT_SHADER,
    transparent: true,
    uniforms: {
      uTemp: { value: initialTempC },
      uTime: { value: 0.0 },
      uFaultIntensity: { value: 0.0 },
      uSelected: { value: 0.0 },
      uHealthMode: { value: 0.0 },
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
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPhase: { value: 0.0 },
      uIntensity: { value: 0.0 },
      uIsRegen: { value: 0.0 },
      uBaseColor: { value: new THREE.Color(0x38bdf8) },
      uPeakColor: { value: new THREE.Color(0xe6edf3) },
    },
  })
}

export function createCoolantFlowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FLOW_VERTEX_SHADER,
    fragmentShader: FLOW_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPhase: { value: 0.0 },
      uIntensity: { value: 0.45 },
      uIsRegen: { value: 0.0 },
      uBaseColor: { value: new THREE.Color(0x0ea5e9) },
      uPeakColor: { value: new THREE.Color(0x7dd3fc) },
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
