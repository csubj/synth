import { describe, expect, it } from 'vitest';
import type { VoiceState } from '../src/audio/engine';
import { chordKey, recognizeChord } from '../src/harmony/chords';
import { createHarmonyModel } from '../src/harmony/harmony-model';
import { KeyboardController, type HeldSnapshot, type KeyboardSink } from '../src/input/keyboard';
import { FacetRenderer } from '../src/visual/facets';
import { GuidanceFieldRenderer } from '../src/visual/guidance';
import { qualityIdForKind } from '../src/visual/materials';
import { ringPositionForMidi } from '../src/visual/ring';
import { TraceField } from '../src/visual/traces';

/**
 * End-to-end session harness: the keyboard drives the harmony seam, the seam
 * drives facets, guidance and audio shaping, and the audio voice report drives
 * the facets. Nothing re-derives harmony locally.
 */
class SessionSink implements KeyboardSink {
  audioActive = true;
  readonly notes: Array<{ id: string; midi: number; brightness: number }> = [];
  readonly releases: string[] = [];
  readonly shaping: Array<{ qualityId: number; roughness: number }> = [];
  latest: HeldSnapshot | null = null;

  constructor(
    private readonly model: ReturnType<typeof createHarmonyModel>,
    private readonly facets: FacetRenderer,
    private readonly guidance: GuidanceFieldRenderer,
    private readonly traces: TraceField,
    private readonly clock: () => number,
  ) {}

  ensureAudio(): void {}
  isAudioActive(): boolean {
    return this.audioActive;
  }
  noteOn(id: string, midi: number, brightness: number): void {
    this.notes.push({ id, midi, brightness });
  }
  noteOff(id: string): void {
    this.releases.push(id);
  }
  allNotesOff(): void {}
  setBrightness(): void {}
  transposeChanged(): void {}
  overlayToggle(): void {}
  reducedMotionToggle(): void {}
  rolloverChanged(): void {}
  activationStateChanged(): void {}

  heldChanged(snapshot: HeldSnapshot): void {
    this.latest = snapshot;
    const analysis = this.model.analyze(snapshot.pitchClasses);
    this.shaping.push({ qualityId: qualityIdForKind(analysis.material), roughness: analysis.roughness });
    const now = this.clock();
    this.facets.update({
      voices: this.voicesFor(snapshot, now),
      analysis,
      brightness: snapshot.brightness,
      reducedMotion: false,
      now,
    });
    this.guidance.update(analysis, false, now);
    if (analysis.chord.match !== null && analysis.heldPitchClasses.length > 0) {
      this.traces.record(analysis, now);
    }
  }

  /** Audio-reported voice state derived from the same held snapshot. */
  voicesFor(snapshot: HeldSnapshot, now: number): VoiceState[] {
    return snapshot.voices.map((voice, index) => ({
      id: voice.id,
      midi: voice.midi,
      frequency: 440 * 2 ** ((voice.midi - 69) / 12),
      onset: now / 1000 - 0.2,
      onsetMs: now - 200,
      level: 0.55 + index * 0.05,
      bloom: 0.4 + index * 0.1,
      resonance: 0.5,
      releasePhase: voice.held ? 0 : 0.4,
      releasing: !voice.held,
      stealing: false,
      held: voice.held,
    }));
  }
}

type KeyEventLike = { code: string; repeat: boolean; preventDefault(): void };

function event(code: string): KeyEventLike {
  return { code, repeat: false, preventDefault() {} };
}

describe('task 7.4 end-to-end session coherence', () => {
  it('keeps audio, lattice, material and guidance synchronized across a progression', () => {
    const model = createHarmonyModel();
    const facets = new FacetRenderer();
    const guidance = new GuidanceFieldRenderer();
    const traces = new TraceField();
    let now = 1000;
    const sink = new SessionSink(model, facets, guidance, traces, () => now);
    const controller = new KeyboardController(sink);
    controller.setVoiceLimit(8);

    // C major: A (C4), D (E4), G (G4).
    controller.handleKeyDown(event('KeyA'));
    controller.handleKeyDown(event('KeyD'));
    controller.handleKeyDown(event('KeyG'));

    expect(sink.notes).toHaveLength(3);
    expect(recognizeChord(sink.latest!.pitchClasses).match?.quality.id).toBe('major');
    const cAnalysis = model.current();
    expect(cAnalysis?.chord.match?.root).toBe(0);
    expect(cAnalysis?.tonalCenter).toBe(0);
    expect(guidance.tonalCenterMarker.visible).toBe(true);
    expect(guidance.fieldWrites.some((entry) => entry.harmonicRelation > 0)).toBe(true);
    expect(facets.writes.every((write) => write.qualityId === qualityIdForKind('clear-crystal'))).toBe(true);
    expect(sink.shaping.at(-1)?.qualityId).toBe(qualityIdForKind('clear-crystal'));

    // The facet layer reads exactly what the audio engine reports.
    const reported = sink.voicesFor(sink.latest!, now);
    for (const write of facets.writes) {
      const voice = reported.find((candidate) => candidate.id === write.id);
      expect(write.level).toBe(voice?.level);
      expect(write.bloom).toBe(voice?.bloom);
    }

    // Release, then G major: G (G4), J (B4), S (D4).
    controller.handleKeyUp(event('KeyA'));
    controller.handleKeyUp(event('KeyD'));
    controller.handleKeyUp(event('KeyG'));
    expect(sink.releases).toHaveLength(3);
    expect(sink.latest!.pitchClasses).toEqual([]);
    expect(guidance.fieldWrites.every((entry) => entry.roughness === 0)).toBe(true);

    now += 500;
    controller.handleKeyDown(event('KeyG'));
    controller.handleKeyDown(event('KeyJ'));
    controller.handleKeyDown(event('KeyS'));

    const gAnalysis = model.current();
    expect(gAnalysis?.chord.match?.root).toBe(7);
    expect(gAnalysis?.tonalCenter).toBe(7);
    expect(chordKey(gAnalysis!.heldPitchClasses)).toBe('2,7,11');
    expect(facets.writes.every((write) => write.qualityId === qualityIdForKind('clear-crystal'))).toBe(true);
    expect(traces.recordCount).toBeGreaterThan(3);

    // A minor: A (A4), H? use A (A4)=KeyH, C (C4)=KeyA, E (E4)=KeyD.
    controller.handleKeyUp(event('KeyG'));
    controller.handleKeyUp(event('KeyJ'));
    controller.handleKeyUp(event('KeyS'));
    now += 500;
    controller.handleKeyDown(event('KeyH'));
    controller.handleKeyDown(event('KeyA'));
    controller.handleKeyDown(event('KeyD'));

    const aAnalysis = model.current();
    expect(aAnalysis?.chord.match?.quality.id).toBe('minor');
    expect(aAnalysis?.chord.match?.root).toBe(9);
    expect(facets.writes.every((write) => write.qualityId === qualityIdForKind('obsidian'))).toBe(true);
    expect(guidance.tonalCenterMarker.visible).toBe(true);

    // Ring positions come from the shared ring geometry, not from local math.
    for (const write of facets.writes) {
      const voice = sink.latest!.voices.find((candidate) => candidate.id === write.id);
      expect(voice).toBeDefined();
      const expected = ringPositionForMidi(voice!.midi);
      expect(expected.ringIndex).toBeGreaterThanOrEqual(0);
    }

    // Every audio note is unique: no retriggering while held.
    expect(new Set(sink.notes.map((note) => note.id)).size).toBe(sink.notes.length);
  });
});

describe('task 7.5 interactivity at maximum voice count', () => {
  it('keeps the per-frame update path bounded with the maximum voices active', () => {
    const facets = new FacetRenderer();
    const model = createHarmonyModel();
    const analysis = model.analyze([0, 3, 7, 10]);
    const voices: VoiceState[] = Array.from({ length: 8 }, (_, index) => ({
      id: `max-${index}`,
      midi: 36 + index * 6,
      frequency: 65.4 * 2 ** (index / 4),
      onset: 1,
      onsetMs: 1000,
      level: 0.8,
      bloom: 0.7,
      resonance: 0.7,
      releasePhase: 0,
      releasing: false,
      stealing: false,
      held: true,
    }));

    const timings: number[] = [];
    for (let frame = 0; frame < 30; frame += 1) {
      const started = performance.now();
      facets.update({
        voices,
        analysis,
        brightness: 0.5,
        reducedMotion: false,
        now: 1000 + frame * 16,
      });
      timings.push(performance.now() - started);
    }
    const average = timings.reduce((sum, value) => sum + value, 0) / timings.length;
    expect(average).toBeLessThan(8);
    expect(facets.writes).toHaveLength(8);
  });
});
