/**
 * Chord recognition — the shared seam described in design.md.
 *
 * Recognition is inversion-agnostic: the same pitch-class set in any octave
 * distribution or voicing yields the same root and quality. The result feeds the
 * audio engine (voice shaping), the visual lattice (material) and the guidance
 * field (relations), so all three tell the same story.
 */

import {
  modulo12,
  pitchClassName,
  pitchClassNames,
  pitchClassSetKey,
} from './pitch-class';
import { setRoughness } from './roughness';

export type MaterialKind =
  | 'clear-crystal'
  | 'obsidian'
  | 'fractured'
  | 'prismatic'
  | 'frosted';

export interface ChordQuality {
  readonly id: string;
  readonly name: string;
  readonly intervals: readonly number[];
  readonly family: 'major' | 'minor' | 'diminished' | 'augmented' | 'suspended' | 'power';
  readonly material: MaterialKind;
  /** Symmetric qualities have no single root; no tonal center can be inferred. */
  readonly symmetric: boolean;
  /** Suspended/ambiguous qualities do not assert a tonal center. */
  readonly assertsTonalCenter: boolean;
}

export const CHORD_QUALITIES: readonly ChordQuality[] = [
  { id: 'major', name: 'major', intervals: [0, 4, 7], family: 'major', material: 'clear-crystal', symmetric: false, assertsTonalCenter: true },
  { id: 'minor', name: 'minor', intervals: [0, 3, 7], family: 'minor', material: 'obsidian', symmetric: false, assertsTonalCenter: true },
  { id: 'diminished', name: 'diminished', intervals: [0, 3, 6], family: 'diminished', material: 'fractured', symmetric: false, assertsTonalCenter: true },
  { id: 'augmented', name: 'augmented', intervals: [0, 4, 8], family: 'augmented', material: 'prismatic', symmetric: true, assertsTonalCenter: false },
  { id: 'major7', name: 'major seventh', intervals: [0, 4, 7, 11], family: 'major', material: 'clear-crystal', symmetric: false, assertsTonalCenter: true },
  { id: 'dominant7', name: 'dominant seventh', intervals: [0, 4, 7, 10], family: 'major', material: 'clear-crystal', symmetric: false, assertsTonalCenter: true },
  { id: 'minor7', name: 'minor seventh', intervals: [0, 3, 7, 10], family: 'minor', material: 'obsidian', symmetric: false, assertsTonalCenter: true },
  { id: 'halfDiminished7', name: 'half-diminished seventh', intervals: [0, 3, 6, 10], family: 'diminished', material: 'fractured', symmetric: false, assertsTonalCenter: true },
  { id: 'diminished7', name: 'diminished seventh', intervals: [0, 3, 6, 9], family: 'diminished', material: 'fractured', symmetric: true, assertsTonalCenter: false },
  { id: 'minorMajor7', name: 'minor-major seventh', intervals: [0, 3, 7, 11], family: 'minor', material: 'obsidian', symmetric: false, assertsTonalCenter: true },
  { id: 'augmented7', name: 'augmented seventh', intervals: [0, 4, 8, 10], family: 'augmented', material: 'prismatic', symmetric: true, assertsTonalCenter: false },
  { id: 'sus2', name: 'suspended second', intervals: [0, 2, 7], family: 'suspended', material: 'frosted', symmetric: false, assertsTonalCenter: false },
  { id: 'sus4', name: 'suspended fourth', intervals: [0, 5, 7], family: 'suspended', material: 'frosted', symmetric: false, assertsTonalCenter: false },
  { id: 'sixth', name: 'sixth', intervals: [0, 4, 7, 9], family: 'major', material: 'clear-crystal', symmetric: false, assertsTonalCenter: true },
  { id: 'minorSixth', name: 'minor sixth', intervals: [0, 3, 7, 9], family: 'minor', material: 'obsidian', symmetric: false, assertsTonalCenter: true },
  { id: 'power', name: 'power chord', intervals: [0, 7], family: 'power', material: 'frosted', symmetric: false, assertsTonalCenter: false },
] as const;

const QUALITY_BY_ID = new Map(CHORD_QUALITIES.map((quality) => [quality.id, quality]));

export function getChordQuality(id: string): ChordQuality | null {
  return QUALITY_BY_ID.get(id) ?? null;
}

export interface ChordMatch {
  readonly root: number;
  readonly quality: ChordQuality;
  readonly pitchClasses: readonly number[];
  readonly intervals: readonly number[];
  readonly bass: number;
  readonly inversion: number;
  readonly label: string;
}

export interface ChordAnalysis {
  readonly recognized: boolean;
  readonly match: ChordMatch | null;
  readonly pitchClasses: readonly number[];
  readonly noteNames: readonly string[];
  readonly noteSetLabel: string;
  readonly roughness: number;
  readonly tonalCenter: number | null;
  readonly tonalCenterName: string | null;
}

function sameIntervalSet(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort((x, y) => x - y);
  const sortedB = [...b].sort((x, y) => x - y);
  return sortedA.every((value, index) => value === sortedB[index]);
}

function buildMatch(
  root: number,
  quality: ChordQuality,
  pitchClasses: readonly number[],
  bassPitchClass?: number,
): ChordMatch {
  const intervals = pitchClasses.map((pc) => modulo12(pc - root)).sort((a, b) => a - b);
  const bass = bassPitchClass !== undefined ? modulo12(bassPitchClass) : root;
  const bassInterval = modulo12(bass - root);
  const inversion = intervals.indexOf(bassInterval);
  const rootName = pitchClassName(root);
  return {
    root,
    quality,
    pitchClasses,
    intervals,
    bass,
    inversion: inversion < 0 ? 0 : inversion,
    label: `${rootName} ${quality.name}`,
  };
}

/**
 * Recognize a pitch-class set. Returns `recognized: false` with the note set and
 * roughness when no named quality matches, so callers never receive "nothing".
 */
export function recognizeChord(pitchClasses: readonly number[], bassPitchClass?: number): ChordAnalysis {
  const unique = [...new Set(pitchClasses.map(modulo12))].sort((a, b) => a - b);
  const noteNames = pitchClassNames(unique);
  const noteSetLabel = noteNames.join(' ');
  const roughness = setRoughness(unique);

  let best: ChordMatch | null = null;
  for (const root of unique) {
    const intervals = unique.map((pc) => modulo12(pc - root));
    for (const quality of CHORD_QUALITIES) {
      if (!sameIntervalSet(intervals, quality.intervals)) continue;
      const candidate = buildMatch(root, quality, unique, bassPitchClass);
      // Prefer the lowest held pitch class as root for symmetric qualities;
      // otherwise keep the first exact match (roots are iterated ascending).
      if (best === null || candidate.root < best.root) best = candidate;
    }
  }

  const tonalCenter = inferTonalCenterFromMatch(best);
  return {
    recognized: best !== null,
    match: best,
    pitchClasses: unique,
    noteNames,
    noteSetLabel,
    roughness,
    tonalCenter,
    tonalCenterName: tonalCenter === null ? null : pitchClassName(tonalCenter),
  };
}

/**
 * Infer a tonal center from a recognized chord. Symmetric qualities and chords
 * without a third (sus, power, single notes, dyads) do not assert a center, so
 * the marker is omitted rather than asserting something misleading.
 */
export function inferTonalCenterFromMatch(match: ChordMatch | null): number | null {
  if (match === null) return null;
  if (match.quality.symmetric) return null;
  if (!match.quality.assertsTonalCenter) return null;
  if (match.pitchClasses.length < 3) return null;
  return match.root;
}

/** Material for a chord quality; unrecognized sets fall back to frosted. */
export function materialForQuality(quality: ChordQuality | null): MaterialKind {
  return quality?.material ?? 'frosted';
}

export function materialForPitchClasses(pitchClasses: readonly number[]): MaterialKind {
  return materialForQuality(recognizeChord(pitchClasses).match?.quality ?? null);
}

/** Stable identity for a recognized chord, used by traces and diagnostics. */
export function chordKey(pitchClasses: readonly number[]): string {
  return pitchClassSetKey(pitchClasses);
}
