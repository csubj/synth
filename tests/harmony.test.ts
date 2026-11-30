import { describe, expect, it } from 'vitest';
import { recognizeChord } from '../src/harmony/chords';
import { buildField, isFieldEmpty, roughestPosition } from '../src/harmony/field';
import {
  enharmonicSpellings,
  fifthsDistance,
  fifthsIndex,
  parsePitchClass,
  pitchClassSetKey,
  toPitchClassSet,
} from '../src/harmony/pitch-class';
import { INTERVAL_CLASS_ROUGHNESS, intervalRoughness } from '../src/harmony/roughness';
import {
  REFERENCE_INTERVAL_RANKING,
  REFERENCE_LABEL_ORDER,
  validateRanking,
} from '../src/harmony/reference-ranking';
import { createHarmonyModel } from '../src/harmony/harmony-model';

describe('task 2.1 pitch-class set with enharmonic equivalence', () => {
  it('resolves enharmonic spellings to the same pitch class', () => {
    const pairs: Array<[string, string, number]> = [
      ['C#', 'Db', 1],
      ['D#', 'Eb', 3],
      ['F#', 'Gb', 6],
      ['G#', 'Ab', 8],
      ['A#', 'Bb', 10],
      ['B#', 'C', 0],
      ['Cb', 'B', 11],
      ['E#', 'F', 5],
      ['Fb', 'E', 4],
      ['Fbb', 'Eb', 3],
      ['Gx', 'A', 9],
      ['C♯', 'D♭', 1],
    ];
    for (const [left, right, expected] of pairs) {
      expect(parsePitchClass(left)).toBe(expected);
      expect(parsePitchClass(right)).toBe(expected);
    }
  });

  it('produces identical set identities for spelling variants', () => {
    const sharp = toPitchClassSet(['C#', 'E', 'G#']);
    const flat = toPitchClassSet(['Db', 'Fb', 'Ab']);
    const mixed = toPitchClassSet(['C#', 'Fb', 'G#']);
    expect(pitchClassSetKey(sharp)).toBe(pitchClassSetKey(flat));
    expect(pitchClassSetKey(sharp)).toBe(pitchClassSetKey(mixed));
    expect(sharp).toEqual([1, 4, 8]);
  });

  it('lists enharmonic spellings for a pitch class', () => {
    const spellings = enharmonicSpellings(1);
    expect(spellings).toContain('C#');
    expect(spellings).toContain('Db');
  });

  it('rejects unparseable spellings', () => {
    expect(parsePitchClass('H')).toBeNull();
    expect(parsePitchClass('C##b')).toBeNull();
  });
});

describe('task 2.2 chord recognition matrix', () => {
  const matrix: Array<{ name: string; pcs: number[]; root: number; quality: string }> = [
    { name: 'C major', pcs: [0, 4, 7], root: 0, quality: 'major' },
    { name: 'F# major', pcs: [6, 10, 1], root: 6, quality: 'major' },
    { name: 'A minor', pcs: [9, 0, 4], root: 9, quality: 'minor' },
    { name: 'C diminished', pcs: [0, 3, 6], root: 0, quality: 'diminished' },
    { name: 'C augmented', pcs: [0, 4, 8], root: 0, quality: 'augmented' },
    { name: 'C major seventh', pcs: [0, 4, 7, 11], root: 0, quality: 'major7' },
    { name: 'C dominant seventh', pcs: [0, 4, 7, 10], root: 0, quality: 'dominant7' },
    { name: 'C minor seventh', pcs: [0, 3, 7, 10], root: 0, quality: 'minor7' },
    { name: 'C half-diminished seventh', pcs: [0, 3, 6, 10], root: 0, quality: 'halfDiminished7' },
    { name: 'C diminished seventh', pcs: [0, 3, 6, 9], root: 0, quality: 'diminished7' },
    { name: 'C minor-major seventh', pcs: [0, 3, 7, 11], root: 0, quality: 'minorMajor7' },
    { name: 'C suspended fourth', pcs: [0, 5, 7], root: 0, quality: 'sus4' },
    { name: 'C sixth', pcs: [0, 4, 7, 9], root: 0, quality: 'sixth' },
  ];

  it.each(matrix)('recognizes $name', ({ pcs, root, quality }) => {
    const analysis = recognizeChord(pcs);
    expect(analysis.recognized).toBe(true);
    expect(analysis.match?.root).toBe(root);
    expect(analysis.match?.quality.id).toBe(quality);
    expect(analysis.noteSetLabel.length).toBeGreaterThan(0);
  });

  it('is inversion-agnostic for voicings and octave distributions', () => {
    const rootPosition = recognizeChord([0, 4, 7], 0);
    const firstInversion = recognizeChord([4, 7, 0], 4);
    const secondInversion = recognizeChord([7, 0, 4], 7);
    expect(firstInversion.match?.root).toBe(0);
    expect(firstInversion.match?.quality.id).toBe('major');
    expect(secondInversion.match?.root).toBe(0);
    expect(secondInversion.match?.quality.id).toBe('major');
    expect(rootPosition.match?.label).toBe(firstInversion.match?.label);
    expect(firstInversion.match?.inversion).toBe(1);
    expect(secondInversion.match?.inversion).toBe(2);
  });

  it('does not match a triad when a seventh is present', () => {
    expect(recognizeChord([0, 4, 7, 11]).match?.quality.id).toBe('major7');
  });
});

describe('task 2.4 unrecognized sets still report', () => {
  it('returns the note set and roughness for an unnamed set', () => {
    const analysis = recognizeChord([0, 1, 6]);
    expect(analysis.recognized).toBe(false);
    expect(analysis.match).toBeNull();
    expect(analysis.noteNames).toHaveLength(3);
    expect(analysis.roughness).toBeGreaterThan(0);
    expect(analysis.tonalCenter).toBeNull();
  });

  it('handles an empty set without throwing', () => {
    const analysis = recognizeChord([]);
    expect(analysis.recognized).toBe(false);
    expect(analysis.noteNames).toHaveLength(0);
    expect(analysis.roughness).toBe(0);
  });
});

describe('task 2.3 roughness model validated against the reference ranking', () => {
  it('matches the documented consonance-to-dissonance ordering', () => {
    const mismatches = validateRanking(intervalRoughness);
    if (mismatches.length > 0) {
      throw new Error(
        `Roughness model does not match the reference ranking:\n${mismatches
          .map((mismatch) => `- ${mismatch.reason}`)
          .join('\n')}`,
      );
    }
    expect(mismatches).toEqual([]);
  });

  it('keeps label bands ordered: smooth < rough < harsh < worst', () => {
    const values = REFERENCE_INTERVAL_RANKING.map((entry) => ({
      label: entry.label,
      value: intervalRoughness(entry.semitones),
    }));
    for (let index = 1; index < values.length; index += 1) {
      const previous = values[index - 1]!;
      const current = values[index]!;
      expect(REFERENCE_LABEL_ORDER.indexOf(current.label)).toBeGreaterThanOrEqual(
        REFERENCE_LABEL_ORDER.indexOf(previous.label),
      );
      expect(current.value).toBeGreaterThanOrEqual(previous.value);
    }
  });

  it('marks the tritone as the most rough interval class', () => {
    const values = Array.from({ length: 11 }, (_, index) => intervalRoughness(index + 1));
    const tritone = intervalRoughness(6);
    expect(tritone).toBe(Math.max(...values));
    expect(INTERVAL_CLASS_ROUGHNESS[6]).toBe(1);
  });

  it('reports a mismatch instead of shipping a mistuned curve', () => {
    const broken = (semitones: number): number => (semitones === 6 ? 0.2 : intervalRoughness(semitones));
    const mismatches = validateRanking(broken);
    expect(mismatches.length).toBeGreaterThan(0);
    expect(mismatches[0]?.current.name).toBe('TT');
  });
});

describe('task 2.5 shared harmonic seam', () => {
  it('exposes recognition, roughness, material and field through one interface', () => {
    const model = createHarmonyModel();
    const analysis = model.analyze([0, 4, 7]);
    expect(analysis.chord.match?.quality.id).toBe('major');
    expect(analysis.roughness).toBeGreaterThan(0);
    expect(analysis.material).toBe('clear-crystal');
    expect(analysis.field).toHaveLength(12);
    expect(model.current()?.revision).toBe(analysis.revision);
  });

  it('publishes updates to subscribers', () => {
    const model = createHarmonyModel();
    const seen: number[] = [];
    const unsubscribe = model.subscribe((analysis) => seen.push(analysis.revision));
    model.analyze([0]);
    model.analyze([0, 4, 7]);
    unsubscribe();
    model.analyze([0, 3, 7]);
    expect(seen).toEqual([1, 2]);
  });

  it('exposes the fifths-ring relation used by the field', () => {
    expect(fifthsIndex(7)).toBe(1);
    expect(fifthsDistance(0, 6)).toBe(6);
    expect(fifthsDistance(0, 7)).toBe(1);
  });
});

describe('task 6.x field, tonal center and clearing', () => {
  it('shows harmonic relation and roughness as independent signals', () => {
    const field = buildField([0]);
    const d = field.find((entry) => entry.pitchClass === 2);
    expect(d).toBeDefined();
    // D is a whole step above C: harmonically near, acoustically rough.
    expect(d!.harmonicRelation).toBeGreaterThan(0.5);
    expect(d!.roughness).toBeGreaterThan(0.5);
  });

  it('marks the tritone position as the roughest for a held major triad', () => {
    const field = buildField([0, 4, 7]);
    const roughest = roughestPosition(field);
    expect(roughest?.pitchClass).toBe(6);
  });

  it('marks the tritone as roughest for a single held note', () => {
    const field = buildField([0]);
    expect(roughestPosition(field)?.pitchClass).toBe(6);
  });

  it('updates when a note is added and clears when all notes are released', () => {
    const empty = buildField([]);
    expect(isFieldEmpty(empty)).toBe(true);
    expect(empty.every((entry) => entry.harmonicRelation === 0 && entry.roughness === 0)).toBe(true);

    const one = buildField([0]);
    const two = buildField([0, 4]);
    expect(one).not.toEqual(two);
    expect(isFieldEmpty(two)).toBe(false);
  });

  it('infers a tonal center for a clear major chord but not for ambiguous sets', () => {
    expect(recognizeChord([0, 4, 7]).tonalCenter).toBe(0);
    expect(recognizeChord([0, 3, 6, 9]).tonalCenter).toBeNull();
    expect(recognizeChord([0, 4, 8]).tonalCenter).toBeNull();
    expect(recognizeChord([0, 1, 6]).tonalCenter).toBeNull();
    expect(recognizeChord([0]).tonalCenter).toBeNull();
    expect(recognizeChord([0, 5, 7]).tonalCenter).toBeNull();
  });
});
