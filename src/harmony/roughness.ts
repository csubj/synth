/**
 * Documented interval-class dissonance model.
 *
 * The guidance field must be honest about acoustic roughness and stable across
 * registers: the same chord has to read the same in every octave, otherwise the
 * field teaches that register changes harmony. A register-dependent
 * partial-beating simulation (Plomp-Levelt / Sethares style) makes the same
 * interval class read differently at different heights, so this model is
 * expressed per interval class and calibrated to the documented reference
 * ranking in design.md ("Two-layer guidance field"):
 *
 *   interval  acoustic roughness   reference label
 *   m2        harsh                dissonant
 *   TT        worst possible       most dissonant
 *   M7        rough                dissonant
 *   m7        rough                dissonant
 *   M2        rough                dissonant
 *   m6        smooth               imperfect consonance
 *   M6        smooth               imperfect consonance
 *   M3        smooth               imperfect consonance
 *   m3        smooth               imperfect consonance
 *   P4        smooth               perfect consonance
 *   P5        smooth               perfect consonance
 *   P1        none                 unison
 *
 * The weights below are the model's documented curve. They are ordered so that
 * every interval the reference calls "smooth" scores below every interval it
 * calls "rough", with m2 above the other rough intervals and TT highest. The
 * tritone is deliberately the maximum because the guidance field must mark the
 * opposite pole of the ring as the most tense position (spec: harmonic
 * guidance, "Tritone is marked as most rough").
 *
 * `tests/roughness.test.ts` validates the ordering against the reference
 * ranking and reports a mismatch instead of letting a mistuned curve ship.
 */

import { intervalClass } from './pitch-class';

/** Roughness per interval class, 0 (none) to 1 (worst possible). */
export const INTERVAL_CLASS_ROUGHNESS: Readonly<Record<number, number>> = {
  0: 0,
  1: 0.88, // m2 — harsh
  2: 0.65, // M2 — rough
  3: 0.3, // m3 — smooth
  4: 0.3, // M3 — smooth
  5: 0.18, // P4 — smooth
  6: 1, // TT — worst possible
  7: 0.1, // P5 — smooth
  8: 0.4, // m6 — smooth
  9: 0.35, // M6 — smooth
  10: 0.6, // m7 — rough
  11: 0.78, // M7 — rough
};

export const MAX_INTERVAL_ROUGHNESS = 1;

/** Roughness contribution of one interval class. */
export function intervalRoughness(semitones: number): number {
  const ic = Math.min(Math.abs(semitones) % 12, 12 - (Math.abs(semitones) % 12));
  return INTERVAL_CLASS_ROUGHNESS[ic] ?? 0;
}

/** Roughness between two pitch classes. */
export function pitchRoughness(a: number, b: number): number {
  return intervalRoughness(intervalClass(a, b));
}

/**
 * Aggregate roughness of a pitch-class set: the mean of all pairwise interval
 * roughness values. A set with no intervals (zero or one pitch class) is
 * trivially smooth.
 */
export function setRoughness(pitchClasses: readonly number[]): number {
  const unique = [...new Set(pitchClasses)];
  if (unique.length < 2) return 0;
  let total = 0;
  let pairs = 0;
  for (let i = 0; i < unique.length; i += 1) {
    for (let j = i + 1; j < unique.length; j += 1) {
      total += pitchRoughness(unique[i] as number, unique[j] as number);
      pairs += 1;
    }
  }
  return pairs === 0 ? 0 : total / pairs;
}

/**
 * Roughness of a candidate pitch class against a held set: the mean interval
 * roughness between the candidate and each held pitch class. This is what the
 * guidance field plots per ring position.
 */
export function roughnessAgainstHeld(candidate: number, held: readonly number[]): number {
  const unique = [...new Set(held)];
  if (unique.length === 0) return 0;
  let total = 0;
  for (const pitchClass of unique) total += pitchRoughness(candidate, pitchClass);
  return total / unique.length;
}

/** Clamp a roughness value into the documented 0-1 range. */
export function clampRoughness(value: number): number {
  return Math.min(MAX_INTERVAL_ROUGHNESS, Math.max(0, value));
}
