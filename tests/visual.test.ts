import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import type { VoiceState } from '../src/audio/engine';
import { createHarmonyModel } from '../src/harmony/harmony-model';
import { FacetRenderer } from '../src/visual/facets';
import { FIELD_LAYER_KIND, GuidanceFieldRenderer } from '../src/visual/guidance';
import { MATERIAL_PARAMETERS, distinguishableWithoutHue, qualityIdForKind } from '../src/visual/materials';
import { ReducedMotionController, type MediaQueryLike } from '../src/visual/reduced-motion';
import { angleForRingIndex, ringPositionFor } from '../src/visual/ring';
import { BLOOM_CONFIG } from '../src/visual/scene';
import { TRACE_CAPACITY, TRACE_LIFETIME_SECONDS, TRACE_MAX_ALPHA, TraceField, traceAlpha } from '../src/visual/traces';

function voice(overrides: Partial<VoiceState> = {}): VoiceState {
  return {
    id: 'v1',
    midi: 60,
    frequency: 261.63,
    onset: 1,
    onsetMs: 1000,
    level: 0.8,
    bloom: 0.5,
    resonance: 0.5,
    releasePhase: 0,
    releasing: false,
    stealing: false,
    held: true,
    ...overrides,
  };
}

describe('task 5.4 instanced facets with shader-driven animation', () => {
  it('keeps per-frame update cost bounded by the fixed instance capacity', () => {
    const facets = new FacetRenderer();
    const analysis = createHarmonyModel().analyze([0, 4, 7]);
    const voices = Array.from({ length: facets.capacity }, (_, index) =>
      voice({ id: `v${index}`, midi: 48 + index, onset: 1, level: 0.7, bloom: 0.6 }),
    );

    const started = performance.now();
    facets.update({ voices, analysis, brightness: 0.5, reducedMotion: false, now: 1200 });
    const elapsed = performance.now() - started;

    expect(facets.writes).toHaveLength(facets.capacity);
    expect(facets.capacity).toBe(16);
    expect(elapsed).toBeLessThan(25);

    // Attribute buffers are fixed-size; voice count never reallocates them.
    expect(facets.mesh.instanceMatrix.count).toBe(facets.capacity);
    const single = facets.readInstance(0);
    expect(single.params).toHaveLength(4);
    expect(single.material).toHaveLength(4);
    expect(single.flags).toHaveLength(4);
  });

  it('does more bounded work for more voices, never unbounded work', () => {
    const facets = new FacetRenderer();
    const analysis = createHarmonyModel().analyze([0, 4, 7]);
    const one = [voice()];
    const many = Array.from({ length: facets.capacity }, (_, index) => voice({ id: `m${index}` }));

    const t1 = performance.now();
    facets.update({ voices: one, analysis, brightness: 0.5, reducedMotion: false, now: 1200 });
    const oneMs = performance.now() - t1;
    const t2 = performance.now();
    facets.update({ voices: many, analysis, brightness: 0.5, reducedMotion: false, now: 1200 });
    const manyMs = performance.now() - t2;

    expect(manyMs).toBeLessThan(Math.max(25, oneMs * 12));
  });
});

describe('task 5.5 note ignition lifecycle driven by audio voice state', () => {
  it('writes the crack age from the audible onset so the crack lands with the strike', () => {
    const facets = new FacetRenderer();
    const analysis = createHarmonyModel().analyze([0, 4, 7]);
    const reported = voice({ onsetMs: 10_000, level: 0.62, bloom: 0.31, releasePhase: 0 });
    facets.update({
      voices: [reported],
      analysis,
      brightness: 0.4,
      reducedMotion: false,
      now: 10_050,
    });

    const write = facets.writes[0];
    expect(write?.id).toBe('v1');
    expect(write?.ignitionAge).toBeCloseTo(0.05, 6);
    expect(write?.level).toBe(reported.level);
    expect(write?.bloom).toBe(reported.bloom);
    expect(write?.releasePhase).toBe(reported.releasePhase);
  });

  it('reflects an engine-driven level change in the same frame', () => {
    const facets = new FacetRenderer();
    const analysis = createHarmonyModel().analyze([0, 4, 7]);
    const before = voice({ id: 'same', level: 0.2, bloom: 0.1 });
    const after = voice({ id: 'same', level: 0.9, bloom: 0.8, onset: 1 });
    facets.update({ voices: [before], analysis, brightness: 0.4, reducedMotion: false, now: 1100 });
    const first = facets.readInstance(0);
    facets.update({ voices: [after], analysis, brightness: 0.4, reducedMotion: false, now: 1200 });
    const second = facets.readInstance(0);
    expect(second.params[1]).toBeGreaterThan(first.params[1]);
    expect(second.params[0]).toBeGreaterThan(first.params[0]);
  });
});

describe('task 5.6 held note evolves and cools on release', () => {
  it('writes bloom and level into the facet parameters and cools on release', () => {
    const facets = new FacetRenderer();
    const analysis = createHarmonyModel().analyze([0, 4, 7]);
    const held = voice({ id: 'held', bloom: 0.95, level: 0.9, releasePhase: 0 });
    const released = voice({ id: 'held', bloom: 0.95, level: 0.3, releasePhase: 0.6, releasing: true, held: false });

    facets.update({ voices: [held], analysis, brightness: 0.4, reducedMotion: false, now: 2000 });
    const heldParams = facets.readInstance(0).params;
    facets.update({ voices: [released], analysis, brightness: 0.4, reducedMotion: false, now: 2500 });
    const releasedParams = facets.readInstance(0).params;

    expect(heldParams[0]).toBeCloseTo(0.95, 6);
    expect(heldParams[1]).toBeCloseTo(0.9, 6);
    expect(releasedParams[2]).toBeCloseTo(0.6, 6);
    expect(releasedParams[1]).toBeLessThan(heldParams[1]);
    // The shader drives transparency and glow from these channels.
    expect(facets.material.fragmentShader).toContain('vParams.x');
    expect(facets.material.fragmentShader).toContain('vParams.y');
  });
});

describe('task 4.4 brightness modifier reaches the visual material', () => {
  it('writes brightness into the facet material response', () => {
    const facets = new FacetRenderer();
    const analysis = createHarmonyModel().analyze([0, 4, 7]);
    facets.update({ voices: [voice()], analysis, brightness: 1, reducedMotion: false, now: 1200 });
    expect(facets.readInstance(0).params[3]).toBe(1);
    expect(facets.material.fragmentShader).toContain('vParams.w');
  });
});

describe('task 5.7/5.8 chord quality as material, readable without hue', () => {  it('maps each required quality to a distinct material', () => {
    const kinds = ['clear-crystal', 'obsidian', 'fractured', 'prismatic'] as const;
    const ids = kinds.map((kind) => qualityIdForKind(kind));
    expect(new Set(ids).size).toBe(4);
    for (let i = 0; i < kinds.length; i += 1) {
      for (let j = i + 1; j < kinds.length; j += 1) {
        expect(distinguishableWithoutHue(kinds[i]!, kinds[j]!)).toBe(true);
      }
    }
  });

  it('keeps quality distinguishable with hue removed', () => {
    const kinds = ['clear-crystal', 'obsidian', 'fractured', 'prismatic'] as const;
    const signatures = kinds.map((kind) => MATERIAL_PARAMETERS[kind]);
    // Non-hue channels that carry quality: opacity, crack, interior glow, edge
    // light, spectral split, separation, roughness.
    const channels = [
      (p: (typeof signatures)[number]) => p.opacity,
      (p: (typeof signatures)[number]) => p.crackAmount,
      (p: (typeof signatures)[number]) => p.interiorGlow,
      (p: (typeof signatures)[number]) => p.edgeLight,
      (p: (typeof signatures)[number]) => p.spectralSplit,
      (p: (typeof signatures)[number]) => p.separation,
      (p: (typeof signatures)[number]) => p.roughness,
    ];
    for (const channel of channels) {
      const values = signatures.map(channel);
      expect(new Set(values.map((value) => value.toFixed(2))).size).toBeGreaterThan(1);
    }
  });

  it('writes the recognized chord quality into the facet material', () => {
    const model = createHarmonyModel();
    const facets = new FacetRenderer();
    const cases: Array<{ pcs: number[]; id: number }> = [
      { pcs: [0, 4, 7], id: qualityIdForKind('clear-crystal') },
      { pcs: [0, 3, 7], id: qualityIdForKind('obsidian') },
      { pcs: [0, 3, 6], id: qualityIdForKind('fractured') },
      { pcs: [0, 4, 8], id: qualityIdForKind('prismatic') },
    ];
    for (const item of cases) {
      const analysis = model.analyze(item.pcs);
      facets.update({
        voices: [voice({ midi: item.pcs[0] as number })],
        analysis,
        brightness: 0.4,
        reducedMotion: false,
        now: 1200,
      });
      expect(facets.readInstance(0).flags[1]).toBe(item.id);
    }
  });
});

describe('task 5.9 selective bloom keeps the stage legible', () => {
  it('thresholds bloom above the ring structure and guidance field', () => {
    expect(BLOOM_CONFIG.threshold).toBeGreaterThan(0.8);

    const luminance = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;
    // Ring structure colour 0x1d3346.
    const ring = luminance(0x1d / 255, 0x33 / 255, 0x46 / 255);
    expect(ring).toBeLessThan(BLOOM_CONFIG.threshold);

    // Guidance layers peak below the threshold so only notes bloom.
    const harmonicPeak = luminance(0.55, 0.95, 1) * (0.15 + 0.6);
    const roughnessPeak = luminance(1, 0.78, 0.35) * (0.3 + 0.6);
    expect(harmonicPeak).toBeLessThan(BLOOM_CONFIG.threshold);
    expect(roughnessPeak).toBeLessThan(BLOOM_CONFIG.threshold);

    // An ignited facet multiplies its emissive output past the threshold.
    const facetPeak = luminance(0.62, 0.86, 1) * (1 + 1.15 * 1);
    expect(facetPeak).toBeGreaterThan(BLOOM_CONFIG.threshold);
  });
});

describe('task 6.1 two-layer field rendered as distinguishable signals', () => {
  it('uses structurally different geometry for relation and roughness', () => {
    const guidance = new GuidanceFieldRenderer();
    expect(FIELD_LAYER_KIND.harmonic).not.toBe(FIELD_LAYER_KIND.roughness);
    expect(guidance.harmonicMesh.geometry.type).toBe('TorusGeometry');
    expect(guidance.roughnessMesh.geometry.type).toBe('ConeGeometry');
    expect(guidance.harmonicMesh.name).toBe('harmonic-relation');
    expect(guidance.roughnessMesh.name).toBe('acoustic-roughness');
  });
});

describe('task 6.2 conflicting signals shown separately', () => {
  it('shows high relation together with high roughness for the M2 position', () => {
    const model = createHarmonyModel();
    const analysis = model.analyze([0]);
    const guidance = new GuidanceFieldRenderer();
    guidance.update(analysis, false, 1000);

    const dIndex = analysis.field.findIndex((entry) => entry.pitchClass === 2);
    expect(dIndex).toBeGreaterThanOrEqual(0);
    const entry = guidance.fieldWrites[dIndex];
    expect(entry?.harmonicRelation).toBeGreaterThan(0.5);
    expect(entry?.roughness).toBeGreaterThan(0.5);
  });
});

describe('task 6.4 field tracks the held chord and clears', () => {
  it('updates when a note is added and clears when all notes are released', () => {
    const model = createHarmonyModel();
    const guidance = new GuidanceFieldRenderer();

    const one = model.analyze([0]);
    guidance.update(one, false, 1000);
    const oneField = guidance.fieldWrites.map((entry) => entry.roughness);

    const two = model.analyze([0, 4]);
    guidance.update(two, false, 1100);
    const twoField = guidance.fieldWrites.map((entry) => entry.roughness);
    expect(twoField).not.toEqual(oneField);

    const empty = model.analyze([]);
    guidance.update(empty, false, 1200);
    expect(guidance.fieldWrites.every((entry) => entry.harmonicRelation === 0 && entry.roughness === 0)).toBe(true);
    expect(guidance.tonalCenterMarker.visible).toBe(false);
  });
});

describe('task 6.5/6.6 tonal-center marker without rotating the ring', () => {
  it('places the marker at the fixed ring position of the inferred center', () => {
    const model = createHarmonyModel();
    const guidance = new GuidanceFieldRenderer();
    const cMajor = model.analyze([0, 4, 7]);
    guidance.update(cMajor, false, 1000);

    expect(cMajor.tonalCenter).toBe(0);
    expect(guidance.tonalCenterMarker.visible).toBe(true);
    const expected = ringPositionFor(0, 4);
    expect(guidance.tonalCenterMarker.position.x).toBeCloseTo(expected.position.x, 6);
    expect(guidance.tonalCenterMarker.position.z).toBeCloseTo(expected.position.z, 6);
  });

  it('keeps every ring position at its fixed angle across tonal centers', () => {
    const model = createHarmonyModel();
    const guidance = new GuidanceFieldRenderer();
    const matrix = new Matrix4();
    const direction = (index: number): number => {
      guidance.harmonicMesh.getMatrixAt(index, matrix);
      const elements = matrix.elements;
      const x = elements[12] as number;
      const z = elements[14] as number;
      const angle = Math.atan2(z, x);
      return (angle + Math.PI * 2) % (Math.PI * 2);
    };

    guidance.update(model.analyze([0, 4, 7]), false, 1000);
    const cAngles = Array.from({ length: 12 }, (_, index) => direction(index));
    guidance.update(model.analyze([7, 11, 2]), false, 2000);
    const gAngles = Array.from({ length: 12 }, (_, index) => direction(index));

    for (let index = 0; index < 12; index += 1) {
      expect(gAngles[index]).toBeCloseTo(cAngles[index] as number, 6);
      expect(gAngles[index]).toBeCloseTo(angleForRingIndex(index), 6);
    }
  });

  it('omits the marker for ambiguous harmony', () => {
    const model = createHarmonyModel();
    const guidance = new GuidanceFieldRenderer();
    for (const pcs of [[0, 3, 6, 9], [0, 4, 8], [0, 1, 6], [0]]) {
      const analysis = model.analyze(pcs);
      expect(analysis.tonalCenter).toBeNull();
      guidance.update(analysis, false, 1000);
      expect(guidance.tonalCenterMarker.visible).toBe(false);
    }
  });
});

describe('task 7.1/7.2 reduced motion', () => {
  class FakeMediaQuery implements MediaQueryLike {
    matches = false;
    private readonly listeners = new Set<(event: { matches: boolean }) => void>();

    addEventListener(_type: 'change', listener: (event: { matches: boolean }) => void): void {
      this.listeners.add(listener);
    }

    removeEventListener(_type: 'change', listener: (event: { matches: boolean }) => void): void {
      this.listeners.delete(listener);
    }

    setMatches(matches: boolean): void {
      this.matches = matches;
      for (const listener of this.listeners) listener({ matches });
    }
  }

  it('suppresses pulsing while keeping position and quality information', () => {
    const facets = new FacetRenderer();
    const analysis = createHarmonyModel().analyze([0, 4, 7]);
    facets.update({
      voices: [voice()],
      analysis,
      brightness: 0.4,
      reducedMotion: true,
      now: 1000,
    });
    expect(facets.readInstance(0).flags[3]).toBe(1);
    expect(facets.readInstance(0).flags[1]).toBe(qualityIdForKind('clear-crystal'));

    const guidance = new GuidanceFieldRenderer();
    guidance.update(analysis, true, 1000);
    const first = guidance.tonalCenterMarker.scale.x;
    guidance.update(analysis, true, 5000);
    expect(guidance.tonalCenterMarker.scale.x).toBe(first);

    // Without reduced motion the marker pulses.
    guidance.update(analysis, false, 1000);
    const pulsedA = guidance.tonalCenterMarker.scale.x;
    guidance.update(analysis, false, 1500);
    expect(guidance.tonalCenterMarker.scale.x).not.toBe(pulsedA);
  });

  it('activates automatically when the operating system requests it', () => {
    const query = new FakeMediaQuery();
    const controller = new ReducedMotionController(query);
    expect(controller.enabled).toBe(false);

    const states: boolean[] = [];
    controller.subscribe((enabled) => states.push(enabled));
    query.setMatches(true);
    expect(controller.enabled).toBe(true);
    expect(states.at(-1)).toBe(true);

    query.setMatches(false);
    expect(controller.enabled).toBe(false);
    expect(states.at(-1)).toBe(false);
  });

  it('supports a manual toggle without overriding the OS request', () => {
    const query = new FakeMediaQuery();
    const controller = new ReducedMotionController(query);
    controller.setEnabled(true);
    expect(controller.enabled).toBe(true);
    query.setMatches(true);
    controller.setEnabled(false);
    expect(controller.enabled).toBe(true);
  });
});

describe('task 7.3 decaying traces of past chords', () => {
  it('accumulates a session artifact that decays and never obscures active notes', () => {
    const traces = new TraceField();
    const model = createHarmonyModel();
    expect(traces.recordCount).toBe(0);

    traces.record(model.analyze([0, 4, 7]), 1000);
    expect(traces.recordCount).toBeGreaterThan(0);

    const fresh = traceAlpha(0, 1);
    const older = traceAlpha(10, 1);
    const spent = traceAlpha(TRACE_LIFETIME_SECONDS, 1);
    expect(fresh).toBeGreaterThan(older);
    expect(older).toBeGreaterThan(spent);
    expect(fresh).toBeLessThanOrEqual(TRACE_MAX_ALPHA);

    // Active facet alpha peaks around 0.8; traces stay far below that and sit
    // below the ring plane, so they never obscure a live note.
    expect(TRACE_MAX_ALPHA).toBeLessThan(0.2);

    for (let index = 0; index < 40; index += 1) {
      traces.record(model.analyze([0, 4, 7]), 1000 + index * 100);
    }
    expect(traces.recordCount).toBeLessThanOrEqual(TRACE_CAPACITY);

    traces.update(1000 + 40 * 100 + TRACE_LIFETIME_SECONDS * 1000, false);
    expect(traces.recordCount).toBe(0);
  });
});
