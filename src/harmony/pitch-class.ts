/**
 * Pitch-class representation.
 *
 * Pitch classes are integers 0-11 with C = 0. Spelling is treated as an
 * orthographic detail: enharmonic spellings (C#/Db, B#/C, Fbb/Eb, ...) resolve
 * to the same pitch class, which is what chord recognition and the ring need.
 */

export const PITCH_CLASS_COUNT = 12;

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

const LETTER_SEMITONES: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const ACCIDENTAL_SEMITONES: Readonly<Record<string, number>> = {
  '#': 1,
  '♯': 1,
  x: 2,
  '##': 2,
  b: -1,
  '♭': -1,
  bb: -2,
};

export function modulo12(value: number): number {
  return ((value % PITCH_CLASS_COUNT) + PITCH_CLASS_COUNT) % PITCH_CLASS_COUNT;
}

/**
 * Parse a pitch-class spelling such as "C", "F#", "Bb", "B#", "Fbb" or "Gx".
 * Returns null when the spelling cannot be parsed.
 */
export function parsePitchClass(input: string): number | null {
  const text = input.trim();
  if (text.length === 0) return null;

  const letter = text[0]?.toUpperCase();
  if (letter === undefined || !(letter in LETTER_SEMITONES)) return null;

  const accidental = text.slice(1);
  const accidentalSemitones = accidental.length === 0 ? 0 : ACCIDENTAL_SEMITONES[accidental];
  if (accidentalSemitones === undefined) return null;

  return modulo12((LETTER_SEMITONES[letter] ?? 0) + accidentalSemitones);
}

/** Render a pitch class. Both spellings are provided so callers can pick one. */
export function pitchClassName(pitchClass: number, spelling: 'sharp' | 'flat' = 'sharp'): string {
  const names = spelling === 'flat' ? FLAT_NAMES : SHARP_NAMES;
  return names[modulo12(pitchClass)] ?? 'C';
}

export function pitchClassNames(pitchClasses: readonly number[], spelling: 'sharp' | 'flat' = 'sharp'): string[] {
  return pitchClasses.map((pc) => pitchClassName(pc, spelling));
}

/** All enharmonic spellings of a pitch class, useful for display and tests. */
export function enharmonicSpellings(pitchClass: number): string[] {
  const target = modulo12(pitchClass);
  const spellings = new Set<string>();
  for (const letter of Object.keys(LETTER_SEMITONES)) {
    for (const accidental of ['', '#', 'b', '##', 'bb', 'x']) {
      const candidate = `${letter}${accidental}`;
      if (parsePitchClass(candidate) === target) spellings.add(candidate);
    }
  }
  return [...spellings].sort();
}

/** Resolve a mix of spellings and integers into a normalized pitch-class set. */
export function toPitchClassSet(inputs: readonly (string | number)[]): number[] {
  const result = new Set<number>();
  for (const input of inputs) {
    if (typeof input === 'number') {
      result.add(modulo12(input));
      continue;
    }
    const parsed = parsePitchClass(input);
    if (parsed === null) throw new Error(`Unparseable pitch class: ${input}`);
    result.add(parsed);
  }
  return [...result].sort((a, b) => a - b);
}

/** Stable identity for a pitch-class set, independent of spelling and order. */
export function pitchClassSetKey(pitchClasses: readonly number[]): string {
  return [...new Set(pitchClasses.map(modulo12))].sort((a, b) => a - b).join(',');
}

export function transposePitchClass(pitchClass: number, semitones: number): number {
  return modulo12(pitchClass + semitones);
}

/** Interval class between two pitch classes: 0-6, directionless. */
export function intervalClass(a: number, b: number): number {
  const raw = modulo12(Math.abs(modulo12(a) - modulo12(b)));
  return Math.min(raw, PITCH_CLASS_COUNT - raw);
}

/** Signed ascending interval from `from` to `to`, 0-11. */
export function ascendingInterval(from: number, to: number): number {
  return modulo12(to - from);
}

/** Position on the fifths ring: C=0, G=1, D=2, ... F=11. */
export function fifthsIndex(pitchClass: number): number {
  return modulo12(pitchClass * 7);
}

/** Circular distance along the fifths ring, 0 (same) to 6 (tritone). */
export function fifthsDistance(a: number, b: number): number {
  const raw = Math.abs(fifthsIndex(a) - fifthsIndex(b));
  return Math.min(raw, PITCH_CLASS_COUNT - raw);
}

/** Pitch class occupying a given fifths-ring position. */
export function pitchClassAtFifthsIndex(index: number): number {
  return modulo12(index * 7);
}
