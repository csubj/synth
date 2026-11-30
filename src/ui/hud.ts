/**
 * Instrument HUD: the recognized chord, tonal center, roughness, rollover advice
 * and current expression state. It only reports values from the shared harmony
 * seam and the audio/input state; it never computes harmony itself.
 */

import type { HarmonyAnalysis } from '../harmony/harmony-model';
import type { HeldSnapshot } from '../input/keyboard';
import type { RolloverAdvice } from '../input/rollover';

export interface HudView {
  textContent: string | null;
}

export interface HudElements {
  chord: HudView | null;
  field: HudView | null;
  status: HudView | null;
}

export interface HudState {
  readonly analysis: HarmonyAnalysis | null;
  readonly held: HeldSnapshot | null;
  readonly rollover: RolloverAdvice | null;
  readonly reducedMotion: boolean;
}

export function hudLines(state: HudState): string[] {
  const analysis = state.analysis;
  const held = state.held;
  const lines: string[] = [];

  if (analysis === null || analysis.heldPitchClasses.length === 0) {
    lines.push('Chord: —');
  } else if (analysis.chord.match) {
    lines.push(`Chord: ${analysis.chord.match.label} (${analysis.material.replace('-', ' ')})`);
  } else {
    lines.push(`Chord: ${analysis.chord.noteSetLabel} — unnamed set`);
  }

  if (analysis !== null && analysis.heldPitchClasses.length > 0) {
    lines.push(
      `Notes: ${analysis.heldNoteNames.join(' ')} · roughness ${analysis.roughness.toFixed(2)}`,
    );
    lines.push(`Tonal center: ${analysis.tonalCenterName ?? 'none (ambiguous)'}`);
  }

  if (held) {
    lines.push(
      `Transpose: ${held.transposeOctaves >= 0 ? '+' : ''}${held.transposeOctaves} octave · brightness ${Math.round(
        held.brightness * 100,
      )}% · sustain ${held.sustain ? 'on' : 'off'}`,
    );
  }

  if (state.rollover) lines.push(state.rollover.message);
  if (state.reducedMotion) lines.push('Reduced motion: on');

  return lines;
}

export class Hud {
  constructor(private readonly elements: HudElements) {}

  update(state: HudState): void {
    const lines = hudLines(state);
    if (this.elements.chord) this.elements.chord.textContent = lines[0] ?? '';
    if (this.elements.field) this.elements.field.textContent = lines.slice(1).join('\n');
    if (this.elements.status) {
      this.elements.status.textContent = state.reducedMotion ? 'reduced motion' : '';
    }
  }
}
