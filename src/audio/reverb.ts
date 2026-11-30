/**
 * Generated impulse response for the shared reverberant space.
 *
 * Deterministic (seeded) so the tail is testable: the impulse must be non-zero
 * for well over the strike window, which is what makes released notes ring
 * instead of stopping dead.
 */

export interface ReverbOptions {
  seconds?: number;
  decay?: number;
  seed?: number;
  sampleRate?: number;
}

/** Small deterministic PRNG so impulse generation is reproducible. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Build a decaying stereo impulse response. Early reflections are sparse and the
 * diffuse tail decays exponentially, giving a shared room rather than a per-note
 * effect.
 */
export function buildReverbImpulse(options: ReverbOptions = {}): {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  seconds: number;
} {
  const seconds = options.seconds ?? 2.6;
  const decay = options.decay ?? 2.4;
  const seed = options.seed ?? 0x5eed;
  const sampleRate = options.sampleRate ?? 48000;
  const length = Math.max(1, Math.floor(seconds * sampleRate));
  const random = mulberry32(seed);
  const left = new Float32Array(length);
  const right = new Float32Array(length);

  // Sparse early reflections at fixed offsets, alternating stereo sides.
  const reflections = [0.011, 0.019, 0.027, 0.041, 0.058, 0.079];
  reflections.forEach((offset, index) => {
    const position = Math.floor(offset * sampleRate);
    if (position >= length) return;
    const gain = 0.55 * Math.pow(0.72, index);
    if (index % 2 === 0) left[position] = (left[position] ?? 0) + gain;
    else right[position] = (right[position] ?? 0) + gain;
  });

  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const envelope = Math.exp((-decay * t) / seconds);
    left[i] = (left[i] ?? 0) + (random() * 2 - 1) * envelope * 0.32;
    right[i] = (right[i] ?? 0) + (random() * 2 - 1) * envelope * 0.32;
  }

  return { left, right, sampleRate, seconds };
}

/** Energy of the impulse after the given offset, used by the reverb test. */
export function impulseTailEnergy(
  impulse: { left: Float32Array; right: Float32Array; sampleRate: number },
  afterSeconds: number,
): number {
  const start = Math.min(impulse.left.length, Math.floor(afterSeconds * impulse.sampleRate));
  let energy = 0;
  for (let i = start; i < impulse.left.length; i += 1) {
    energy += (impulse.left[i] as number) ** 2 + (impulse.right[i] as number) ** 2;
  }
  return energy;
}
