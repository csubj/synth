import { beforeAll, describe, expect, it } from 'vitest';

interface VoiceReport {
  id: string;
  midi: number;
  onset: number;
  level: number;
  bloom: number;
  resonance: number;
  releasePhase: number;
  releasing: boolean;
  stealing: boolean;
  held: boolean;
}

interface WorkletMessage {
  type: string;
  time?: number;
  voices?: VoiceReport[];
  master?: { limiterGain: number; peak: number };
  id?: string;
  midi?: number;
  onset?: number;
}

interface WorkletProcessorLike {
  port: { postMessage(message: unknown): void; onmessage: ((event: { data: unknown }) => void) | null };
  receive(message: unknown): void;
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
  voices: unknown[];
}

type ProcessorCtor = new () => WorkletProcessorLike;

const SAMPLE_RATE = 48000;
const BLOCK = 128;

const scope = globalThis as unknown as {
  registerProcessor?: (name: string, ctor: ProcessorCtor) => void;
  __crystalVoiceProcessor?: ProcessorCtor;
};

let Processor: ProcessorCtor;

beforeAll(async () => {
  scope.registerProcessor = (_name: string, ctor: ProcessorCtor) => {
    Processor = ctor;
  };
  await import('../src/audio/crystal-voice.worklet.js');
  if (Processor === undefined) Processor = scope.__crystalVoiceProcessor as ProcessorCtor;
  expect(Processor).toBeTypeOf('function');
});

interface Harness {
  proc: WorkletProcessorLike;
  messages: WorkletMessage[];
  render(seconds: number): Float32Array;
  renderAndCollect(seconds: number): { audio: Float32Array; states: WorkletMessage[] };
}

function createHarness(): Harness {
  const proc = new Processor();
  const messages: WorkletMessage[] = [];
  proc.port.postMessage = (message: unknown) => {
    messages.push(message as WorkletMessage);
  };

  const render = (seconds: number): Float32Array => {
    const total = Math.ceil(seconds * SAMPLE_RATE);
    const out = new Float32Array(total);
    let offset = 0;
    while (offset < total) {
      const left = new Float32Array(BLOCK);
      const right = new Float32Array(BLOCK);
      proc.process([], [[left, right]]);
      const take = Math.min(BLOCK, total - offset);
      out.set(left.subarray(0, take), offset);
      offset += take;
    }
    return out;
  };

  const renderAndCollect = (seconds: number) => {
    const before = messages.length;
    const audio = render(seconds);
    return { audio, states: messages.slice(before).filter((message) => message.type === 'state') };
  };

  return { proc, messages, render, renderAndCollect };
}

function rms(samples: Float32Array, fromSeconds: number, toSeconds: number): number {
  const start = Math.floor(fromSeconds * SAMPLE_RATE);
  const end = Math.min(samples.length, Math.floor(toSeconds * SAMPLE_RATE));
  let sum = 0;
  let count = 0;
  for (let i = start; i < end; i += 1) {
    const value = samples[i] as number;
    sum += value * value;
    count += 1;
  }
  return count === 0 ? 0 : Math.sqrt(sum / count);
}

function zeroCrossingRate(samples: Float32Array, fromSeconds: number, toSeconds: number): number {
  const start = Math.floor(fromSeconds * SAMPLE_RATE);
  const end = Math.min(samples.length, Math.floor(toSeconds * SAMPLE_RATE));
  let crossings = 0;
  let count = 0;
  for (let i = start + 1; i < end; i += 1) {
    const previous = samples[i - 1] as number;
    const current = samples[i] as number;
    if ((previous >= 0 && current < 0) || (previous < 0 && current >= 0)) crossings += 1;
    count += 1;
  }
  return count === 0 ? 0 : crossings / count;
}

function maxAbs(samples: Float32Array): number {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return peak;
}

function maxDelta(samples: Float32Array): number {
  let delta = 0;
  for (let i = 1; i < samples.length; i += 1) {
    delta = Math.max(delta, Math.abs((samples[i] as number) - (samples[i - 1] as number)));
  }
  return delta;
}

function voiceReports(states: WorkletMessage[], id: string): VoiceReport[] {
  const reports: VoiceReport[] = [];
  for (const state of states) {
    for (const voice of state.voices ?? []) {
      if (voice.id === id) reports.push(voice);
    }
  }
  return reports;
}

describe('task 3.1 inharmonic strike on onset', () => {
  it('produces an audible, bright transient that decays inside the strike window', () => {
    const harness = createHarness();
    harness.proc.receive({ type: 'noteOn', id: 'strike', midi: 60, brightness: 0.8 });
    const audio = harness.render(0.5);

    const onsetRms = rms(audio, 0, 0.02);
    const onsetBrightness = zeroCrossingRate(audio, 0, 0.02);
    const sustainRms = rms(audio, 0.2, 0.26);

    expect(onsetRms).toBeGreaterThan(0.01);
    // Inharmonic bell partials put far more zero crossings in the onset than a
    // 261 Hz fundamental ever could (0.011 crossings/sample).
    expect(onsetBrightness).toBeGreaterThan(0.025);
    // The strike must not persist through the sustain.
    expect(sustainRms).toBeLessThan(onsetRms * 0.35);
    expect(Number.isFinite(onsetRms)).toBe(true);
  });

  it('starts with a bright strike before any sustained tone', () => {
    const harness = createHarness();
    harness.proc.receive({ type: 'noteOn', id: 'bright', midi: 72, brightness: 1 });
    const { audio } = harness.renderAndCollect(0.12);
    const early = zeroCrossingRate(audio, 0.001, 0.01);
    const later = zeroCrossingRate(audio, 0.08, 0.11);
    expect(early).toBeGreaterThan(later);
  });

  it('raises timbre brightness with the brightness modifier', () => {
    const dark = createHarness();
    dark.proc.receive({ type: 'noteOn', id: 'dark', midi: 60, brightness: 0 });
    const darkAudio = dark.render(0.04);

    const bright = createHarness();
    bright.proc.receive({ type: 'noteOn', id: 'bright', midi: 60, brightness: 1 });
    const brightAudio = bright.render(0.04);

    expect(zeroCrossingRate(brightAudio, 0.001, 0.03)).toBeGreaterThan(
      zeroCrossingRate(darkAudio, 0.001, 0.03),
    );
  });
});

describe('task 3.2 harmonic bloom while held', () => {
  it('rises with hold duration and stabilizes at a maximum', () => {
    const harness = createHarness();
    harness.proc.receive({ type: 'noteOn', id: 'bloom', midi: 60, brightness: 0.6 });
    const { states } = harness.renderAndCollect(9);

    const reports = voiceReports(states, 'bloom');
    expect(reports.length).toBeGreaterThan(4);

    const blooms = reports.map((report) => report.bloom);
    const resonances = reports.map((report) => report.resonance);
    const first = blooms[0] as number;
    const middle = blooms[Math.floor(blooms.length / 2)] as number;
    const last = blooms[blooms.length - 1] as number;

    expect(first).toBeLessThan(middle);
    expect(middle).toBeLessThan(last);
    expect(last).toBeGreaterThan(0.95);
    expect(last).toBeLessThanOrEqual(1.0001);
    expect(resonances[resonances.length - 1]).toBeGreaterThan(resonances[0] as number);
    expect(resonances[resonances.length - 1]).toBeLessThanOrEqual(1.0001);
  });
});

describe('task 3.3 short presses do not bloom', () => {
  it('contributes negligible sustained layer for a quick press', () => {
    const short = createHarness();
    short.proc.receive({ type: 'noteOn', id: 'short', midi: 60, brightness: 0.6 });
    short.render(0.03);
    short.proc.receive({ type: 'noteOff', id: 'short' });
    const shortAudio = short.render(0.6);

    const held = createHarness();
    held.proc.receive({ type: 'noteOn', id: 'held', midi: 60, brightness: 0.6 });
    const heldAudio = held.render(0.6);

    const shortSustain = rms(shortAudio, 0.35, 0.45);
    const heldSustain = rms(heldAudio, 0.35, 0.45);
    expect(shortSustain).toBeLessThan(heldSustain * 0.3);

    const shortStates = short.messages.filter((message) => message.type === 'state');
    const lastShort = voiceReports(shortStates, 'short').at(-1);
    expect(lastShort?.bloom).toBeLessThan(0.1);
  });
});

describe('task 3.4 polyphony limit and smooth voice stealing', () => {
  it('reclaims the oldest voice without a click', () => {
    const harness = createHarness();
    harness.proc.receive({ type: 'setMaxVoices', value: 4 });
    harness.proc.receive({ type: 'noteOn', id: 'a', midi: 60 });
    harness.proc.receive({ type: 'noteOn', id: 'b', midi: 64 });
    harness.proc.receive({ type: 'noteOn', id: 'c', midi: 67 });
    harness.proc.receive({ type: 'noteOn', id: 'd', midi: 72 });
    const before = harness.render(0.12);

    harness.proc.receive({ type: 'noteOn', id: 'e', midi: 76 });
    const after = harness.render(0.35);

    const stolen = harness.messages.filter((message) => message.type === 'stolen');
    expect(stolen).toHaveLength(1);
    expect(stolen[0]?.id).toBe('a');

    // The waveform already has large slew from the bright strikes; a hard cut
    // would add a step larger than that baseline. A 25 ms fade does not.
    const baseline = maxDelta(before);
    const stealWindow = maxDelta(after.subarray(0, Math.floor(0.1 * SAMPLE_RATE)));
    expect(stealWindow).toBeLessThan(baseline * 1.1);
    expect(maxAbs(after)).toBeLessThan(1);
  });

  it('keeps the newest note sounding after stealing', () => {
    const harness = createHarness();
    harness.proc.receive({ type: 'setMaxVoices', value: 2 });
    harness.proc.receive({ type: 'noteOn', id: 'one', midi: 60 });
    harness.proc.receive({ type: 'noteOn', id: 'two', midi: 64 });
    harness.render(0.05);
    harness.proc.receive({ type: 'noteOn', id: 'three', midi: 69 });
    const { states } = harness.renderAndCollect(0.2);
    expect(voiceReports(states, 'three').length).toBeGreaterThan(0);
  });
});

describe('task 3.5 gain staging and output limiting', () => {
  it('does not clip at the maximum voice count across registers', () => {
    const harness = createHarness();
    harness.proc.receive({ type: 'setMaxVoices', value: 8 });
    const midis = [36, 43, 48, 55, 60, 72, 84, 96];
    midis.forEach((midi, index) => {
      harness.proc.receive({ type: 'noteOn', id: `v${index}`, midi, brightness: 1 });
    });
    const audio = harness.render(3);

    expect(maxAbs(audio)).toBeLessThan(1);
    for (const sample of audio) expect(Number.isFinite(sample)).toBe(true);

    const peaks = harness.messages
      .filter((message) => message.type === 'state')
      .map((message) => message.master?.peak ?? 0);
    expect(Math.max(...peaks)).toBeLessThanOrEqual(1.0001);
  });

  it('controls a loud dense transient', () => {
    const harness = createHarness();
    harness.proc.receive({ type: 'setMaxVoices', value: 8 });
    for (let index = 0; index < 8; index += 1) {
      harness.proc.receive({ type: 'noteOn', id: `t${index}`, midi: 48 + index, brightness: 1 });
    }
    const audio = harness.render(0.15);
    expect(maxAbs(audio)).toBeLessThan(1);
  });
});

describe('task 3.7 live per-voice state exposure', () => {
  it('reports pitch, onset, level, bloom, resonance and release phase', () => {
    const harness = createHarness();
    harness.proc.receive({ type: 'noteOn', id: 'state', midi: 69, brightness: 0.4 });
    const { states: heldStates } = harness.renderAndCollect(0.3);
    const held = voiceReports(heldStates, 'state').at(-1);
    expect(held).toBeDefined();
    expect(held!.midi).toBe(69);
    expect(held!.onset).toBeGreaterThanOrEqual(0);
    expect(held!.level).toBeGreaterThan(0);
    expect(held!.bloom).toBeGreaterThan(0);
    expect(held!.resonance).toBeGreaterThan(0);
    expect(held!.held).toBe(true);
    expect(held!.releasing).toBe(false);

    harness.proc.receive({ type: 'noteOff', id: 'state' });
    const { states: releasedStates } = harness.renderAndCollect(0.25);
    const released = voiceReports(releasedStates, 'state').at(-1);
    expect(released).toBeDefined();
    expect(released!.releasing).toBe(true);
    expect(released!.releasePhase).toBeGreaterThan(0);
    expect(released!.level).toBeLessThan(held!.level);
  });

  it('reports altered state when the engine changes brightness or shaping', () => {
    const harness = createHarness();
    harness.proc.receive({ type: 'noteOn', id: 'shaped', midi: 60, brightness: 0 });
    harness.render(0.4);
    harness.proc.receive({ type: 'setBrightness', value: 1 });
    harness.proc.receive({ type: 'setShaping', qualityId: 0, roughness: 0.1 });
    const { states } = harness.renderAndCollect(0.3);
    expect(voiceReports(states, 'shaped').length).toBeGreaterThan(0);
  });
});
