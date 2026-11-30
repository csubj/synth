/**
 * Shader sources for the crystalline stage.
 *
 * All animation lives in shaders so per-frame CPU work is bounded to instance
 * parameter uploads and does not scale with voice count. Reduced motion is a
 * per-instance flag that suppresses pulsing while keeping position and material
 * information intact.
 */

export const CRYSTAL_NOISE_GLSL = /* glsl */ `
float crystalHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
`;

export const FACET_VERTEX_SHADER = /* glsl */ `
uniform float uTime;

attribute vec4 aParams;   // x: bloom, y: level, z: releasePhase, w: brightness
attribute vec4 aMaterial; // x: interiorGlow, y: edgeLight, z: crackAmount, w: spectralSplit
attribute vec4 aFlags;    // x: ignitionAge, y: qualityId, z: active, w: reducedMotion

varying vec3 vNormalV;
varying vec3 vViewV;
varying vec4 vParams;
varying vec4 vMaterial;
varying vec4 vFlags;
varying vec3 vWorld;

${CRYSTAL_NOISE_GLSL}

void main() {
  vec3 pos = position;
  float quality = aFlags.y;
  float crackNoise = crystalHash(position * 4.0 + vec3(quality * 1.7 + 0.5));
  float crackMask = smoothstep(0.45, 0.9, crackNoise);

  // Structural fracture: cracks open wider as the material destabilizes and the
  // note blooms. Ignition age (from the DSP onset) opens the crack with the
  // strike rather than on a fixed timer.
  float ignition = clamp(aFlags.x / 0.12, 0.0, 1.0);
  pos += normal * crackMask * aMaterial.z * (0.22 + 0.45 * aParams.x) * (0.35 + 0.65 * ignition);

  // Ignition expansion, driven by the audible envelope, not a fixed animation.
  float ignite = 1.0 + 0.18 * aParams.y;
  float pulse = mix(1.0 + 0.05 * sin(uTime * 2.5 + quality * 6.0 + crackNoise * 3.0), 1.0, aFlags.w);
  pos *= ignite * pulse;

  vec4 world = instanceMatrix * vec4(pos, 1.0);
  vec4 mv = modelViewMatrix * world;
  gl_Position = projectionMatrix * mv;

  vNormalV = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vViewV = normalize(-mv.xyz);
  vParams = aParams;
  vMaterial = aMaterial;
  vFlags = aFlags;
  vWorld = world.xyz;
}
`;

export const FACET_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;

varying vec3 vNormalV;
varying vec3 vViewV;
varying vec4 vParams;
varying vec4 vMaterial;
varying vec4 vFlags;
varying vec3 vWorld;

${CRYSTAL_NOISE_GLSL}

void main() {
  float quality = vFlags.y;
  float fresnel = pow(1.0 - max(dot(normalize(vNormalV), normalize(vViewV)), 0.0), 2.0);
  float crackNoise = crystalHash(vWorld * 5.0 + vec3(quality));
  float crack = smoothstep(0.52, 0.95, crackNoise) * vMaterial.z;
  float glow = 1.0 + 1.15 * vParams.y * (0.4 + 0.6 * clamp(vFlags.x / 0.12, 0.0, 1.0));

  vec3 color;
  float alpha;

  if (quality < 0.5) {
    // Major: clear crystal with interior glow.
    float core = vMaterial.x * (0.65 + 0.35 * sin(vWorld.y * 2.0 + uTime * 0.8));
    color = vec3(0.62, 0.86, 1.0) * (0.45 + 0.95 * core) + fresnel * vec3(0.75, 0.92, 1.0) * 0.45;
    alpha = mix(0.34, 0.8, vParams.x) * (1.0 - 0.35 * crack);
  } else if (quality < 1.5) {
    // Minor: dark opaque material, light only at the edges.
    color = vec3(0.03, 0.038, 0.055) + fresnel * vMaterial.y * vec3(0.55, 0.72, 0.95);
    alpha = 0.96;
  } else if (quality < 2.5) {
    // Diminished: fractured, separating, dark cracks.
    color = mix(vec3(0.2, 0.14, 0.12), vec3(0.68, 0.52, 0.46), vMaterial.x) * (1.0 - 0.85 * crack);
    color += fresnel * vMaterial.y * 0.55;
    alpha = 0.88 - 0.5 * crack;
  } else if (quality < 3.5) {
    // Augmented: material splits light spectrally.
    float disp = fresnel * 6.0 + vWorld.y * 2.0 + uTime * 0.35;
    color = vec3(
      0.55 + 0.45 * sin(disp),
      0.55 + 0.45 * sin(disp + 2.094),
      0.55 + 0.45 * sin(disp + 4.188)
    );
    color *= 0.55 + 0.85 * vMaterial.x;
    alpha = 0.74;
  } else {
    // Frosted fallback for unrecognized or ambiguous sets.
    color = vec3(0.42, 0.48, 0.54) * (0.55 + vMaterial.x) + fresnel * 0.35;
    alpha = 0.84;
  }

  // Cracked material must read darker in luminance so quality survives without
  // hue.
  color *= 1.0 - 0.55 * crack;

  // Brightness modifier: the material itself responds, not just the audio.
  color *= 0.8 + 0.45 * vParams.w;

  gl_FragColor = vec4(color * glow, clamp(alpha * (0.4 + 0.9 * vParams.y), 0.0, 1.0));
}
`;

export const HARMONIC_FIELD_VERTEX_SHADER = /* glsl */ `
uniform float uTime;

attribute vec2 aField;   // x: harmonic relation, y: roughness
attribute vec4 aFlags;   // x: ringIndex, y: active, z: reducedMotion, w: tonalCenter

varying vec2 vField;
varying vec4 vFlags;

void main() {
  vec3 pos = position;
  // Smooth arc: thickness and radius follow harmonic relation, never roughness.
  float relation = aField.x;
  pos *= 0.85 + 0.55 * relation;
  float pulse = mix(1.0 + 0.03 * sin(uTime * 2.0 + aFlags.x), 1.0, aFlags.z);
  pos *= pulse;

  vec4 world = instanceMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * world;
  vField = aField;
  vFlags = aFlags;
}
`;

export const HARMONIC_FIELD_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vField;
varying vec4 vFlags;

void main() {
  float relation = vField.x;
  if (relation <= 0.001) discard;
  // Cool, smooth, rounded signal for harmonic relation. Kept below the bloom
  // threshold so only ignited notes bloom.
  vec3 color = mix(vec3(0.25, 0.55, 0.85), vec3(0.55, 0.95, 1.0), relation);
  float emphasis = relation * relation;
  gl_FragColor = vec4(color * (0.15 + 0.6 * emphasis), emphasis * 0.8);
}
`;

export const ROUGHNESS_FIELD_VERTEX_SHADER = /* glsl */ `
uniform float uTime;

attribute vec2 aField;   // x: harmonic relation, y: roughness
attribute vec4 aFlags;   // x: ringIndex, y: active, z: reducedMotion, w: tonalCenter

varying vec2 vField;
varying vec4 vFlags;

${CRYSTAL_NOISE_GLSL}

void main() {
  vec3 pos = position;
  // Angular spike: length follows roughness only, so the two layers stay
  // independent rather than averaged.
  float roughness = aField.y;
  float jitter = crystalHash(vec3(aFlags.x * 7.13, 1.7, 3.3));
  pos *= vec3(0.7 + 0.6 * jitter, 0.6 + 2.4 * roughness, 0.7 + 0.6 * jitter);
  float pulse = mix(1.0 + 0.12 * roughness * sin(uTime * 3.2 + aFlags.x), 1.0, aFlags.z);
  pos *= pulse;

  vec4 world = instanceMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * world;
  vField = aField;
  vFlags = aFlags;
}
`;

export const ROUGHNESS_FIELD_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vField;
varying vec4 vFlags;

void main() {
  float roughness = vField.y;
  if (roughness <= 0.001) discard;
  // Warm, hard-edged signal for acoustic roughness. Also below the bloom
  // threshold.
  vec3 color = mix(vec3(0.85, 0.45, 0.2), vec3(1.0, 0.78, 0.35), roughness);
  gl_FragColor = vec4(color * (0.3 + 0.6 * roughness), roughness * 0.9);
}
`;

export const FRACTURE_VERTEX_SHADER = /* glsl */ `
uniform float uTime;

attribute vec3 aJitter;

varying float vCrack;
varying vec3 vWorld;

${CRYSTAL_NOISE_GLSL}

void main() {
  vec3 pos = position;
  float scar = crystalHash(pos * 3.0 + aJitter);
  pos += normal * (scar - 0.5) * 0.28;
  pos += aJitter * 0.05;

  vec4 world = modelMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
  vCrack = scar;
  vWorld = world.xyz;
}
`;

export const FRACTURE_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;

varying float vCrack;
varying vec3 vWorld;

void main() {
  // A permanent structural scar: cold, dark, faintly lit along the fracture.
  float depth = smoothstep(0.25, 0.85, vCrack);
  vec3 color = mix(vec3(0.02, 0.03, 0.05), vec3(0.28, 0.42, 0.55), depth);
  float shimmer = 0.85 + 0.15 * sin(uTime * 0.6 + vWorld.y);
  gl_FragColor = vec4(color * shimmer, 0.9);
}
`;

export const TRACE_VERTEX_SHADER = /* glsl */ `
uniform float uTime;

attribute vec4 aTrace; // x: bornAt, y: qualityId, z: intensity, w: reducedMotion

varying vec4 vTrace;

void main() {
  vec4 world = instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * world;
  vTrace = aTrace;
}
`;

export const TRACE_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uTraceLifetime;

varying vec4 vTrace;

void main() {
  float age = uTime - vTrace.x;
  float decay = clamp(1.0 - age / uTraceLifetime, 0.0, 1.0);
  if (decay <= 0.01) discard;
  // Traces are deliberately faint so they never obscure active notes.
  float alpha = decay * decay * vTrace.z * 0.22;
  vec3 color = mix(vec3(0.5, 0.6, 0.7), vec3(0.75, 0.8, 0.9), vTrace.y / 4.0);
  gl_FragColor = vec4(color, alpha);
}
`;
