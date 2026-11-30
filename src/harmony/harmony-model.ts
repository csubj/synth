/**
 * The shared harmonic seam.
 *
 * One model identifies the held pitch-class set, chord root/quality, roughness,
 * tonal center and the two-layer field. Audio, visual and guidance code all
 * consume this interface — none of them re-derives harmony on its own, so the
 * three cannot disagree. A future scored challenge mode attaches here too.
 */

import {
  type ChordAnalysis,
  materialForQuality,
  recognizeChord,
  type MaterialKind,
} from './chords';
import { buildField, type FieldEntry } from './field';
import { pitchClassNames } from './pitch-class';

export interface HarmonyAnalysis {
  readonly revision: number;
  readonly timestamp: number;
  readonly heldPitchClasses: readonly number[];
  readonly heldNoteNames: readonly string[];
  readonly chord: ChordAnalysis;
  readonly roughness: number;
  readonly tonalCenter: number | null;
  readonly tonalCenterName: string | null;
  readonly material: MaterialKind;
  readonly field: readonly FieldEntry[];
}

export interface HarmonySeam {
  readonly id: 'harmony';
  /** Analyze a held pitch-class set and publish the result to subscribers. */
  analyze(held: readonly number[], bassPitchClass?: number): HarmonyAnalysis;
  /** Most recent analysis, or null before anything has been analyzed. */
  current(): HarmonyAnalysis | null;
  subscribe(listener: (analysis: HarmonyAnalysis) => void): () => void;
}

const EMPTY_ANALYSIS_BASE = {
  heldPitchClasses: [] as readonly number[],
  heldNoteNames: [] as readonly string[],
} as const;

export class HarmonyModel implements HarmonySeam {
  readonly id = 'harmony' as const;

  private revision = 0;
  private latest: HarmonyAnalysis | null = null;
  private readonly listeners = new Set<(analysis: HarmonyAnalysis) => void>();

  analyze(held: readonly number[], bassPitchClass?: number): HarmonyAnalysis {
    const unique = [...new Set(held)].sort((a, b) => a - b);
    const chord = recognizeChord(unique, bassPitchClass);
    const field = buildField(unique);
    this.revision += 1;
    const analysis: HarmonyAnalysis = {
      revision: this.revision,
      timestamp: Date.now(),
      heldPitchClasses: unique,
      heldNoteNames: unique.length === 0 ? EMPTY_ANALYSIS_BASE.heldNoteNames : pitchClassNames(unique),
      chord,
      roughness: chord.roughness,
      tonalCenter: chord.tonalCenter,
      tonalCenterName: chord.tonalCenterName,
      material: materialForQuality(chord.match?.quality ?? null),
      field,
    };
    this.latest = analysis;
    for (const listener of this.listeners) listener(analysis);
    return analysis;
  }

  current(): HarmonyAnalysis | null {
    return this.latest;
  }

  subscribe(listener: (analysis: HarmonyAnalysis) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

/** Convenience factory so callers depend on the interface, not the class. */
export function createHarmonyModel(): HarmonySeam {
  return new HarmonyModel();
}
