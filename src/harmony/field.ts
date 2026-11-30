/**
 * Two-layer affinity field.
 *
 * For every ring position the field reports two separate signals:
 *
 *  - harmonic relation: proximity along the fifths ring, i.e. how related the
 *    pitch class is to the held notes harmonically;
 *  - acoustic roughness: interval-class roughness against the held notes.
 *
 * The two are never averaged into one number. Roughness and relation disagree
 * for about half the ring (the M2 position is harmonically near and acoustically
 * rough; the m6 position is harmonically distant and acoustically smooth), and
 * that disagreement is the point of the instrument.
 */

import { fifthsDistance, fifthsIndex, pitchClassAtFifthsIndex } from './pitch-class';
import { roughnessAgainstHeld } from './roughness';

export interface FieldEntry {
  /** Pitch class occupying this ring position. */
  readonly pitchClass: number;
  /** Position on the fixed fifths ring (0 = C). */
  readonly ringIndex: number;
  /** 0 (opposite pole) to 1 (same pitch class as a held note). */
  readonly harmonicRelation: number;
  /** 0 (smooth) to 1 (worst possible). */
  readonly roughness: number;
}

const MAX_FIFTHS_DISTANCE = 6;

export function harmonicRelationToHeld(candidate: number, held: readonly number[]): number {
  const unique = [...new Set(held)];
  if (unique.length === 0) return 0;
  let best = MAX_FIFTHS_DISTANCE;
  for (const pitchClass of unique) {
    const distance = fifthsDistance(candidate, pitchClass);
    if (distance < best) best = distance;
  }
  return 1 - best / MAX_FIFTHS_DISTANCE;
}

/**
 * Build the field for the whole ring. Ring positions are emitted in fixed
 * fifths order (index 0 = C, index 1 = G, ...), never rotated by tonal center.
 */
export function buildField(held: readonly number[]): FieldEntry[] {
  const unique = [...new Set(held)];
  const entries: FieldEntry[] = [];
  for (let ringIndex = 0; ringIndex < 12; ringIndex += 1) {
    const pitchClass = pitchClassAtFifthsIndex(ringIndex);
    entries.push({
      pitchClass,
      ringIndex,
      harmonicRelation: unique.length === 0 ? 0 : harmonicRelationToHeld(pitchClass, unique),
      roughness: unique.length === 0 ? 0 : roughnessAgainstHeld(pitchClass, unique),
    });
  }
  return entries;
}

/** The ring position with the highest roughness for the held set. */
export function roughestPosition(field: readonly FieldEntry[]): FieldEntry | null {
  let best: FieldEntry | null = null;
  for (const entry of field) {
    if (best === null || entry.roughness > best.roughness) best = entry;
  }
  return best;
}

/** True when the field carries no signal (nothing held). */
export function isFieldEmpty(field: readonly FieldEntry[]): boolean {
  return field.every((entry) => entry.harmonicRelation === 0 && entry.roughness === 0);
}

export { fifthsIndex };
