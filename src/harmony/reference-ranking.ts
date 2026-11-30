/**
 * Reference ranking used to validate the roughness model before the guidance
 * field is trusted. The ordering and labels come from design.md's two-layer
 * guidance table: consonance-to-dissonance from smooth perfect consonances up
 * to the tritone as the worst possible interval.
 */

export interface ReferenceInterval {
  readonly semitones: number;
  readonly name: string;
  readonly label: 'smooth' | 'rough' | 'harsh' | 'worst';
}

/** Consonance-to-dissonance reference ranking, most consonant first. */
export const REFERENCE_INTERVAL_RANKING: readonly ReferenceInterval[] = [
  { semitones: 7, name: 'P5', label: 'smooth' },
  { semitones: 5, name: 'P4', label: 'smooth' },
  { semitones: 3, name: 'm3', label: 'smooth' },
  { semitones: 4, name: 'M3', label: 'smooth' },
  { semitones: 9, name: 'M6', label: 'smooth' },
  { semitones: 8, name: 'm6', label: 'smooth' },
  { semitones: 10, name: 'm7', label: 'rough' },
  { semitones: 2, name: 'M2', label: 'rough' },
  { semitones: 11, name: 'M7', label: 'rough' },
  { semitones: 1, name: 'm2', label: 'harsh' },
  { semitones: 6, name: 'TT', label: 'worst' },
] as const;

/** Labels must not interleave: every smooth < every rough < harsh < worst. */
export const REFERENCE_LABEL_ORDER: readonly ReferenceInterval['label'][] = [
  'smooth',
  'rough',
  'harsh',
  'worst',
];

export interface RankingMismatch {
  readonly previous: ReferenceInterval;
  readonly current: ReferenceInterval;
  readonly previousValue: number;
  readonly currentValue: number;
  readonly reason: string;
}

/**
 * Compare the model's values against the reference ranking. Returns an empty
 * array when the ordering matches; otherwise returns one entry per violation so
 * the caller can report the mismatch instead of proceeding.
 */
export function validateRanking(
  model: (semitones: number) => number,
  ranking: readonly ReferenceInterval[] = REFERENCE_INTERVAL_RANKING,
): RankingMismatch[] {
  const mismatches: RankingMismatch[] = [];
  let previousValue = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < ranking.length; i += 1) {
    const current = ranking[i] as ReferenceInterval;
    const value = model(current.semitones);
    if (value < previousValue) {
      mismatches.push({
        previous: ranking[i - 1] as ReferenceInterval,
        current,
        previousValue,
        currentValue: value,
        reason: `${current.name} (${value}) must not be less rough than ${(ranking[i - 1] as ReferenceInterval).name} (${previousValue})`,
      });
    }
    previousValue = value;
  }
  return mismatches;
}

/** Highest label present in the ranking; used to assert the top position. */
export function mostDissonantReference(): ReferenceInterval {
  return REFERENCE_INTERVAL_RANKING[REFERENCE_INTERVAL_RANKING.length - 1] as ReferenceInterval;
}
