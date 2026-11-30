import { describe, expect, it } from 'vitest';
import { recognizeChord } from '../src/harmony/chords';
import {
  KeyboardController,
  type HeldSnapshot,
  type KeyboardSink,
} from '../src/input/keyboard';
import { KEY_BINDINGS, bindingGroups, midiForOffset } from '../src/input/mapping';
import type { RolloverAdvice } from '../src/input/rollover';
import { allBindingRows, overlayCoversAllBindings } from '../src/ui/overlay';

class FakeSink implements KeyboardSink {
  audioActive = false;
  activationCalls = 0;
  readonly notes: Array<{ id: string; midi: number; brightness: number }> = [];
  readonly releases: string[] = [];
  readonly brightnessValues: number[] = [];
  readonly snapshots: HeldSnapshot[] = [];
  readonly transposeValues: number[] = [];
  readonly rolloverAdvice: RolloverAdvice[] = [];
  readonly activationStates: boolean[] = [];
  overlayToggles = 0;
  reducedMotionToggles = 0;
  allNotesOffCalls = 0;

  ensureAudio(): Promise<void> {
    this.activationCalls += 1;
    this.audioActive = true;
    return Promise.resolve();
  }

  isAudioActive(): boolean {
    return this.audioActive;
  }

  noteOn(id: string, midi: number, brightness: number): void {
    this.notes.push({ id, midi, brightness });
  }

  noteOff(id: string): void {
    this.releases.push(id);
  }

  allNotesOff(): void {
    this.allNotesOffCalls += 1;
  }

  setBrightness(value: number): void {
    this.brightnessValues.push(value);
  }

  heldChanged(snapshot: HeldSnapshot): void {
    this.snapshots.push(snapshot);
  }

  transposeChanged(octaves: number): void {
    this.transposeValues.push(octaves);
  }

  overlayToggle(): void {
    this.overlayToggles += 1;
  }

  reducedMotionToggle(): void {
    this.reducedMotionToggles += 1;
  }

  rolloverChanged(advice: RolloverAdvice): void {
    this.rolloverAdvice.push(advice);
  }

  activationStateChanged(active: boolean): void {
    this.activationStates.push(active);
  }
}

type KeyEventLike = { code: string; repeat: boolean; preventDefault(): void };

function event(code: string, repeat = false): KeyEventLike {
  return { code, repeat, preventDefault() {} };
}

function createController(sink: FakeSink): KeyboardController {
  const controller = new KeyboardController(sink);
  controller.setVoiceLimit(8);
  return controller;
}

describe('task 4.1 piano-like key-to-pitch mapping', () => {
  it('sounds the documented pitch for every mapped pitch key', () => {
    const sink = new FakeSink();
    sink.audioActive = true;
    const controller = createController(sink);

    const pitchBindings = KEY_BINDINGS.filter((binding) => binding.role === 'pitch');
    expect(pitchBindings.length).toBeGreaterThanOrEqual(17);

    for (const binding of pitchBindings) {
      sink.notes.length = 0;
      controller.handleKeyDown(event(binding.code));
      controller.handleKeyUp(event(binding.code));
      expect(sink.notes).toHaveLength(1);
      expect(sink.notes[0]?.midi).toBe(midiForOffset(binding.offset ?? 0, 0));
    }

    // The mapping spans roughly one and a half octaves.
    const offsets = pitchBindings.map((binding) => binding.offset ?? 0);
    expect(Math.min(...offsets)).toBe(0);
    expect(Math.max(...offsets)).toBeGreaterThanOrEqual(16);
  });

  it('ignores unmapped keys entirely', () => {
    const sink = new FakeSink();
    sink.audioActive = true;
    const controller = createController(sink);
    controller.handleKeyDown(event('KeyR'));
    controller.handleKeyDown(event('Digit1'));
    controller.handleKeyUp(event('KeyR'));
    expect(sink.notes).toHaveLength(0);
    expect(sink.releases).toHaveLength(0);
    expect(sink.snapshots).toHaveLength(0);
  });

  it('lays out naturals and accidentals on adjacent rows', () => {
    const groups = bindingGroups();
    expect(groups.naturals.length).toBeGreaterThan(0);
    expect(groups.accidentals.length).toBeGreaterThan(0);
    const naturalCodes = new Set(groups.naturals.map((binding) => binding.code));
    const accidentalCodes = new Set(groups.accidentals.map((binding) => binding.code));
    for (const code of naturalCodes) expect(accidentalCodes.has(code)).toBe(false);
  });
});

describe('task 4.2 hold and release with auto-repeat suppression', () => {
  it('starts exactly one voice for a held key', () => {
    const sink = new FakeSink();
    sink.audioActive = true;
    const controller = createController(sink);

    controller.handleKeyDown(event('KeyA'));
    controller.handleKeyDown(event('KeyA', true));
    controller.handleKeyDown(event('KeyA', true));
    expect(sink.notes).toHaveLength(1);

    controller.handleKeyUp(event('KeyA'));
    expect(sink.releases).toHaveLength(1);
    expect(sink.snapshots.at(-1)?.voices).toHaveLength(0);
  });

  it('keeps the voice active while held', () => {
    const sink = new FakeSink();
    sink.audioActive = true;
    const controller = createController(sink);
    controller.handleKeyDown(event('KeyA'));
    expect(sink.releases).toHaveLength(0);
    expect(controller.snapshot.voices[0]?.held).toBe(true);
  });
});

describe('task 4.3 sustain modifier freezes the chord', () => {
  it('keeps the chord ringing after pitch keys are released', () => {
    const sink = new FakeSink();
    sink.audioActive = true;
    const controller = createController(sink);

    controller.handleKeyDown(event('KeyA'));
    controller.handleKeyDown(event('KeyD'));
    controller.handleKeyDown(event('KeyG'));
    controller.handleKeyDown(event('ShiftLeft'));
    controller.handleKeyUp(event('KeyA'));
    controller.handleKeyUp(event('KeyD'));
    controller.handleKeyUp(event('KeyG'));

    expect(sink.releases).toHaveLength(0);
    expect(sink.snapshots.at(-1)?.sustain).toBe(true);
    expect(sink.snapshots.at(-1)?.pitchClasses).toEqual([0, 4, 7]);

    controller.handleKeyUp(event('ShiftLeft'));
    expect(sink.releases).toHaveLength(3);
  });
});

describe('task 4.4 brightness modifier', () => {
  it('changes brightness for audio and visual consumers', () => {
    const sink = new FakeSink();
    sink.audioActive = true;
    const controller = createController(sink);

    controller.handleKeyDown(event('KeyB'));
    expect(sink.brightnessValues.at(-1)).toBe(1);
    expect(sink.snapshots.at(-1)?.brightness).toBe(1);

    controller.handleKeyUp(event('KeyB'));
    expect(sink.brightnessValues.at(-1)).toBeLessThan(0.5);
    expect(sink.snapshots.at(-1)?.brightness).toBeLessThan(0.5);
  });
});
describe('task 4.5 transpose controls', () => {
  it('shifts subsequent pitches by octave', () => {
    const sink = new FakeSink();
    sink.audioActive = true;
    const controller = createController(sink);

    controller.handleKeyDown(event('KeyX'));
    controller.handleKeyUp(event('KeyX'));
    expect(controller.snapshot.transposeOctaves).toBe(1);

    controller.handleKeyDown(event('KeyA'));
    controller.handleKeyUp(event('KeyA'));
    expect(sink.notes.at(-1)?.midi).toBe(72);

    controller.handleKeyDown(event('KeyZ'));
    controller.handleKeyUp(event('KeyZ'));
    controller.handleKeyDown(event('KeyZ'));
    controller.handleKeyUp(event('KeyZ'));
    expect(controller.snapshot.transposeOctaves).toBe(-1);

    controller.handleKeyDown(event('KeyA'));
    controller.handleKeyUp(event('KeyA'));
    expect(sink.notes.at(-1)?.midi).toBe(48);
  });
});

describe('task 4.6 chord aggregation', () => {
  it('reports a three-note chord for three held keys', () => {
    const sink = new FakeSink();
    sink.audioActive = true;
    const controller = createController(sink);

    controller.handleKeyDown(event('KeyA'));
    controller.handleKeyDown(event('KeyD'));
    controller.handleKeyDown(event('KeyG'));

    const snapshot = sink.snapshots.at(-1);
    expect(snapshot?.pitchClasses).toEqual([0, 4, 7]);
    expect(snapshot?.midiNotes).toHaveLength(3);
    expect(snapshot?.voices).toHaveLength(3);

    const analysis = recognizeChord(snapshot!.pitchClasses);
    expect(analysis.match?.quality.id).toBe('major');
    expect(analysis.match?.root).toBe(0);
  });

  it('drops a stolen voice from the held set', () => {
    const sink = new FakeSink();
    sink.audioActive = true;
    const controller = createController(sink);
    controller.handleKeyDown(event('KeyA'));
    const id = sink.notes[0]?.id;
    expect(id).toBeDefined();
    controller.handleStolen(id!);
    expect(controller.snapshot.pitchClasses).toEqual([]);
  });
});

describe('task 4.7 key-binding overlay', () => {
  it('covers every binding from the running instrument', () => {
    expect(overlayCoversAllBindings()).toBe(true);
    expect(allBindingRows()).toHaveLength(KEY_BINDINGS.length);
    const keys = allBindingRows().map((row) => row.keys);
    expect(keys).toContain('Shift');
    expect(keys).toContain('B');
    expect(keys).toContain('Z');
    expect(keys).toContain('X');
    expect(keys).toContain('Q');
  });

  it('toggles from the keyboard binding', () => {
    const sink = new FakeSink();
    sink.audioActive = true;
    const controller = createController(sink);
    controller.handleKeyDown(event('KeyQ'));
    expect(sink.overlayToggles).toBe(1);
    controller.handleKeyDown(event('KeyM'));
    expect(sink.reducedMotionToggles).toBe(1);
  });
});

describe('task 1.3/1.4 activation gate behaviour', () => {
  it('activates audio on the first key press and then sounds the note', async () => {
    const sink = new FakeSink();
    const controller = createController(sink);
    controller.handleKeyDown(event('KeyA'));
    await Promise.resolve();
    await Promise.resolve();

    expect(sink.activationCalls).toBeGreaterThan(0);
    expect(sink.activationStates.at(-1)).toBe(true);
    expect(sink.notes).toHaveLength(1);
  });

  it('activates audio even for an unmapped key but starts no voice', async () => {
    const sink = new FakeSink();
    const controller = createController(sink);
    controller.handleKeyDown(event('KeyR'));
    await Promise.resolve();
    await Promise.resolve();
    expect(sink.activationCalls).toBeGreaterThan(0);
    expect(sink.notes).toHaveLength(0);
  });
});
