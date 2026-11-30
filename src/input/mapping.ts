/**
 * Documented keyboard binding.
 *
 * The layout is piano-like: one letter row carries the natural notes and the row
 * above carries the remaining pitch classes, covering roughly one and a half
 * octaves from C4. Bindings are keyed by KeyboardEvent.code so they stay stable
 * when a modifier changes KeyboardEvent.key (Shift + A reports "A").
 */

import { modulo12 } from '../harmony/pitch-class';

export const BASE_MIDI = 60; // C4
export const MIN_TRANSPOSE_OCTAVES = -2;
export const MAX_TRANSPOSE_OCTAVES = 2;

export type BindingRole =
  | 'pitch'
  | 'sustain'
  | 'brightness'
  | 'transpose-down'
  | 'transpose-up'
  | 'overlay'
  | 'reduced-motion';

export interface KeyBinding {
  readonly code: string;
  readonly cap: string;
  readonly role: BindingRole;
  /** Semitone offset from C4 for pitch bindings. */
  readonly offset?: number;
  readonly description: string;
}

const PITCH_ROWS: ReadonlyArray<{ code: string; cap: string; offset: number; description: string }> = [
  { code: 'KeyA', cap: 'A', offset: 0, description: 'C4' },
  { code: 'KeyW', cap: 'W', offset: 1, description: 'C♯4 / D♭4' },
  { code: 'KeyS', cap: 'S', offset: 2, description: 'D4' },
  { code: 'KeyE', cap: 'E', offset: 3, description: 'D♯4 / E♭4' },
  { code: 'KeyD', cap: 'D', offset: 4, description: 'E4' },
  { code: 'KeyF', cap: 'F', offset: 5, description: 'F4' },
  { code: 'KeyT', cap: 'T', offset: 6, description: 'F♯4 / G♭4' },
  { code: 'KeyG', cap: 'G', offset: 7, description: 'G4' },
  { code: 'KeyY', cap: 'Y', offset: 8, description: 'G♯4 / A♭4' },
  { code: 'KeyH', cap: 'H', offset: 9, description: 'A4' },
  { code: 'KeyU', cap: 'U', offset: 10, description: 'A♯4 / B♭4' },
  { code: 'KeyJ', cap: 'J', offset: 11, description: 'B4' },
  { code: 'KeyK', cap: 'K', offset: 12, description: 'C5' },
  { code: 'KeyO', cap: 'O', offset: 13, description: 'C♯5 / D♭5' },
  { code: 'KeyL', cap: 'L', offset: 14, description: 'D5' },
  { code: 'KeyP', cap: 'P', offset: 15, description: 'D♯5 / E♭5' },
  { code: 'Semicolon', cap: ';', offset: 16, description: 'E5' },
];

const MODIFIER_BINDINGS: readonly KeyBinding[] = [
  { code: 'ShiftLeft', cap: 'Shift', role: 'sustain', description: 'Sustain — freezes the held chord' },
  { code: 'ShiftRight', cap: 'Shift', role: 'sustain', description: 'Sustain — freezes the held chord' },
  { code: 'KeyB', cap: 'B', role: 'brightness', description: 'Brightness — brighter timbre and material' },
  { code: 'KeyZ', cap: 'Z', role: 'transpose-down', description: 'Transpose down one octave' },
  { code: 'KeyX', cap: 'X', role: 'transpose-up', description: 'Transpose up one octave' },
  { code: 'KeyQ', cap: 'Q', role: 'overlay', description: 'Show / hide the key-binding overlay' },
  { code: 'KeyM', cap: 'M', role: 'reduced-motion', description: 'Toggle reduced motion' },
];

export const KEY_BINDINGS: readonly KeyBinding[] = [
  ...PITCH_ROWS.map((row) => ({
    code: row.code,
    cap: row.cap,
    role: 'pitch' as const,
    offset: row.offset,
    description: row.description,
  })),
  ...MODIFIER_BINDINGS,
];

const BINDINGS_BY_CODE = new Map(KEY_BINDINGS.map((binding) => [binding.code, binding]));

export function bindingForCode(code: string): KeyBinding | null {
  return BINDINGS_BY_CODE.get(code) ?? null;
}

export function isPitchBinding(binding: KeyBinding): boolean {
  return binding.role === 'pitch';
}

/** MIDI note for a pitch binding at the given transpose register. */
export function midiForOffset(offset: number, transposeOctaves: number): number {
  const octaves = Math.min(MAX_TRANSPOSE_OCTAVES, Math.max(MIN_TRANSPOSE_OCTAVES, transposeOctaves));
  return BASE_MIDI + offset + octaves * 12;
}

export function pitchClassForMidi(midi: number): number {
  return modulo12(midi);
}

/** Rows for the discoverable overlay, split by role. */
export function bindingGroups(): {
  naturals: KeyBinding[];
  accidentals: KeyBinding[];
  modifiers: KeyBinding[];
} {
  const pitchBindings = KEY_BINDINGS.filter(isPitchBinding);
  return {
    naturals: pitchBindings.filter((binding) => (binding.offset ?? 0) % 12 === 0 || [2, 4, 5, 7, 9, 11].includes((binding.offset ?? 0) % 12)),
    accidentals: pitchBindings.filter((binding) => [1, 3, 6, 8, 10].includes((binding.offset ?? 0) % 12)),
    modifiers: KEY_BINDINGS.filter((binding) => binding.role !== 'pitch'),
  };
}

export function clampTranspose(octaves: number): number {
  return Math.min(MAX_TRANSPOSE_OCTAVES, Math.max(MIN_TRANSPOSE_OCTAVES, octaves));
}
