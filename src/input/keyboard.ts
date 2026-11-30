/**
 * Keyboard instrument controller.
 *
 * Turns physical key events into voices and expression. The controller is the
 * only place that interprets key input; it publishes the held pitch-class set so
 * the harmony seam, the visualization and the guidance field all work from the
 * same snapshot.
 *
 * Semantics:
 *  - one voice per held key; OS auto-repeat never retriggers;
 *  - releasing a pitch key releases its voice unless the sustain modifier is
 *    engaged, in which case the chord is frozen until sustain is released;
 *  - brightness is a held modifier; transpose shifts subsequent pitches;
 *  - unmapped keys are ignored entirely;
 *  - pointer input never reaches this controller (camera only).
 */

import {
  bindingForCode,
  clampTranspose,
  type KeyBinding,
  midiForOffset,
  pitchClassForMidi,
} from './mapping';
import { RolloverProbe, type RolloverAdvice } from './rollover';

export interface HeldVoice {
  readonly id: string;
  readonly midi: number;
  readonly keyCode: string;
  readonly held: boolean;
  readonly sustained: boolean;
}

export interface HeldSnapshot {
  readonly pitchClasses: readonly number[];
  readonly midiNotes: readonly number[];
  readonly voices: readonly HeldVoice[];
  readonly brightness: number;
  readonly transposeOctaves: number;
  readonly sustain: boolean;
  readonly audioActive: boolean;
}

export interface KeyboardSink {
  /** Resolve once audio output is running; may be synchronous in tests. */
  ensureAudio(): Promise<void> | void;
  isAudioActive(): boolean;
  noteOn(id: string, midi: number, brightness: number): void;
  noteOff(id: string): void;
  allNotesOff(): void;
  setBrightness(value: number): void;
  heldChanged(snapshot: HeldSnapshot): void;
  transposeChanged(octaves: number): void;
  overlayToggle(): void;
  reducedMotionToggle(): void;
  rolloverChanged(advice: RolloverAdvice): void;
  activationStateChanged(active: boolean): void;
}

interface ActiveVoice {
  id: string;
  midi: number;
  keyCode: string;
  held: boolean;
  sustained: boolean;
}

export const BASE_BRIGHTNESS = 0.35;
export const MODIFIER_BRIGHTNESS = 1;

export class KeyboardController {
  private readonly sink: KeyboardSink;
  private readonly probe = new RolloverProbe();
  private readonly activeVoices = new Map<string, ActiveVoice>();
  private readonly pressedCodes = new Set<string>();
  private readonly sustainCodes = new Set<string>();
  private transposeOctaves = 0;
  private brightness = BASE_BRIGHTNESS;
  private voiceCounter = 0;
  private detachTarget: (() => void) | null = null;

  constructor(sink: KeyboardSink) {
    this.sink = sink;
  }

  get heldPitchClasses(): number[] {
    return [...new Set([...this.activeVoices.values()].map((voice) => pitchClassForMidi(voice.midi)))].sort(
      (a, b) => a - b,
    );
  }

  get snapshot(): HeldSnapshot {
    return {
      pitchClasses: this.heldPitchClasses,
      midiNotes: [...this.activeVoices.values()].map((voice) => voice.midi).sort((a, b) => a - b),
      voices: [...this.activeVoices.values()].map((voice) => ({ ...voice })),
      brightness: this.brightness,
      transposeOctaves: this.transposeOctaves,
      sustain: this.sustainCodes.size > 0,
      audioActive: this.sink.isAudioActive(),
    };
  }

  /** Attach to a DOM target (window in the browser, a fake target in tests). */
  attach(target: EventTarget): () => void {
    const onKeyDown = (event: Event) => this.handleKeyDown(event as KeyboardEvent);
    const onKeyUp = (event: Event) => this.handleKeyUp(event as KeyboardEvent);
    const onBlur = () => this.releaseAll();
    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('keyup', onKeyUp);
    target.addEventListener('blur', onBlur);
    this.detachTarget = () => {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', onBlur);
    };
    return () => this.detach();
  }

  detach(): void {
    this.detachTarget?.();
    this.detachTarget = null;
  }

  handleKeyDown(event: Pick<KeyboardEvent, 'code' | 'repeat' | 'preventDefault'>): void {
    const binding = bindingForCode(event.code);
    if (binding === null) {
      // Any key activates audio, even when it is not bound to a pitch.
      if (!this.sink.isAudioActive()) void this.activateAudio();
      return;
    }
    event.preventDefault?.();

    // Auto-repeat suppression: a held key never starts a second voice.
    if (event.repeat) return;
    if (this.pressedCodes.has(binding.code)) return;
    this.pressedCodes.add(binding.code);

    if (!this.sink.isAudioActive()) void this.activateAudio();

    switch (binding.role) {
      case 'pitch':
        this.pressPitch(binding);
        break;
      case 'sustain':
        this.sustainCodes.add(binding.code);
        this.publishHeld();
        break;
      case 'brightness':
        this.setBrightness(MODIFIER_BRIGHTNESS);
        break;
      case 'transpose-down':
        this.setTranspose(this.transposeOctaves - 1);
        break;
      case 'transpose-up':
        this.setTranspose(this.transposeOctaves + 1);
        break;
      case 'overlay':
        this.sink.overlayToggle();
        break;
      case 'reduced-motion':
        this.sink.reducedMotionToggle();
        break;
      default:
        break;
    }
  }

  handleKeyUp(event: Pick<KeyboardEvent, 'code' | 'preventDefault'>): void {
    const binding = bindingForCode(event.code);
    if (binding === null) return;
    event.preventDefault?.();
    this.pressedCodes.delete(binding.code);

    switch (binding.role) {
      case 'pitch':
        this.releasePitch(binding);
        break;
      case 'sustain':
        this.sustainCodes.delete(binding.code);
        if (this.sustainCodes.size === 0) this.releaseSustained();
        this.publishHeld();
        break;
      case 'brightness':
        this.setBrightness(BASE_BRIGHTNESS);
        break;
      default:
        break;
    }
  }

  /** The engine reclaimed a voice (polyphony limit); drop it from the held set. */
  handleStolen(id: string): void {
    if (!this.activeVoices.delete(id)) return;
    this.publishHeld();
  }

  releaseAll(): void {
    for (const voice of this.activeVoices.values()) this.sink.noteOff(voice.id);
    this.activeVoices.clear();
    this.pressedCodes.clear();
    this.sustainCodes.clear();
    this.sink.allNotesOff();
    this.publishHeld();
  }

  private pressPitch(binding: KeyBinding): void {
    const midi = midiForOffset(binding.offset ?? 0, this.transposeOctaves);
    this.voiceCounter += 1;
    const id = `voice-${this.voiceCounter}`;
    const voice: ActiveVoice = {
      id,
      midi,
      keyCode: binding.code,
      held: true,
      sustained: this.sustainCodes.size > 0,
    };
    this.activeVoices.set(id, voice);

    this.probe.record(this.activePitchKeyCount());
    this.sink.rolloverChanged(this.probe.advice(this.configuredLimit()));

    const start = () => {
      if (!this.activeVoices.has(id)) return;
      this.sink.noteOn(id, midi, this.brightness);
      this.publishHeld();
    };

    if (this.sink.isAudioActive()) {
      start();
      return;
    }

    // Activation gate: the first key press both activates audio and sounds the
    // note, so the player's first gesture is not swallowed.
    void this.activateAudio()
      .then(() => {
        if (this.activeVoices.has(id)) start();
      })
      .catch(() => {
        this.activeVoices.delete(id);
        this.publishHeld();
      });
  }

  private activateAudio(): Promise<void> {
    return Promise.resolve(this.sink.ensureAudio())
      .then(() => {
        this.sink.activationStateChanged(this.sink.isAudioActive());
      })
      .catch(() => {
        this.sink.activationStateChanged(false);
      });
  }

  private releasePitch(binding: KeyBinding): void {
    for (const voice of this.activeVoices.values()) {
      if (voice.keyCode !== binding.code) continue;
      voice.held = false;
      if (this.sustainCodes.size > 0) {
        voice.sustained = true;
        continue;
      }
      this.sink.noteOff(voice.id);
      this.activeVoices.delete(voice.id);
    }
    this.probe.record(this.activePitchKeyCount());
    this.sink.rolloverChanged(this.probe.advice(this.configuredLimit()));
    this.publishHeld();
  }

  private releaseSustained(): void {
    for (const [id, voice] of this.activeVoices) {
      if (!voice.sustained) continue;
      this.sink.noteOff(id);
      this.activeVoices.delete(id);
    }
  }

  private activePitchKeyCount(): number {
    return new Set([...this.activeVoices.values()].map((voice) => voice.keyCode)).size;
  }

  private configuredLimit(): number {
    // The controller does not own the voice limit; the app reports it through the
    // snapshot sink. A conservative default keeps the advice meaningful before
    // the engine is configured.
    return this.voiceLimit ?? 8;
  }

  private voiceLimit: number | undefined;

  setVoiceLimit(limit: number): void {
    this.voiceLimit = limit;
    this.sink.rolloverChanged(this.probe.advice(limit));
  }

  get rolloverProbe(): RolloverProbe {
    return this.probe;
  }

  private setBrightness(value: number): void {
    this.brightness = Math.min(1, Math.max(0, value));
    this.sink.setBrightness(this.brightness);
    this.publishHeld();
  }

  private setTranspose(octaves: number): void {
    this.transposeOctaves = clampTranspose(octaves);
    this.sink.transposeChanged(this.transposeOctaves);
    this.publishHeld();
  }

  private publishHeld(): void {
    this.sink.heldChanged(this.snapshot);
  }
}
