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

varying vec3 vWorldPos;

float gridLine(vec2 coord, float spacing, float width) {
  vec2 scaled = coord / spacing;
  vec2 deriv = fwidth(scaled);
  vec2 grid = abs(fract(scaled - 0.5) - 0.5) / max(deriv, vec2(0.0001));
  float line = min(grid.x, grid.y);
  return 1.0 - min(line / width, 1.0);
}

void main() {
  float dist = length(vWorldPos.xz);
  float radialFade = 1.0 - smoothstep(2.8, 9.5, dist);
  if (radialFade <= 0.005) {
    discard;
  }

  float minor = gridLine(vWorldPos.xz, 0.25, 1.0);
  float major = gridLine(vWorldPos.xz, 1.0, 1.35);

  vec3 minorColor = mix(vec3(0.110, 0.137, 0.176), uSurfaceTint * 0.45, uTintMix);
  vec3 majorColor = mix(vec3(0.184, 0.231, 0.294), uSurfaceTint, uTintMix);
  vec3 axisX = vec3(0.220, 0.741, 0.973);

  float centerMask = 1.0 - smoothstep(0.0, 0.025, abs(vWorldPos.z));
  vec3 lineColor = mix(minorColor, majorColor, major);
  lineColor = mix(lineColor, axisX, centerMask * 0.45);

  float alpha = max(minor * 0.35, major * 0.75) * radialFade;
  alpha = max(alpha, centerMask * 0.22 * radialFade);

  gl_FragColor = vec4(lineColor, alpha);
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
    },
  })
}
