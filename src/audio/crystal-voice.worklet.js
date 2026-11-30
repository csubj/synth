/**
 * Crystal voice AudioWorklet processor.
 *
 * Self-contained classic script: AudioWorkletGlobalScope has no module loader in
 * every target browser, so this file must not import anything. It is exercised
 * directly by tests, which stub `registerProcessor` and `AudioWorkletProcessor`.
 *
 * Synthesis model (design.md: "Inharmonic attack, harmonic sustain"):
 *
 *   strike   inharmonic bell partials, ~75 ms decay, gone before the sustain
 *   bloom    harmonic partials + rising resonance, saturating while held
 *   release  exponential tail; voice removal is left to the shared reverb
 *   steal    25 ms fade-out ramp so reclaiming a voice never clicks
 *   master   gain staging, smooth limiter, tanh soft clip (hard bound < 1.0)
 *
 * Voice state is posted to the main thread so the visualization reads the same
 * envelope the listener hears instead of re-deriving it from key events.
 */

const FALLBACK_SAMPLE_RATE = 48000;
const SAMPLE_RATE = typeof sampleRate === 'number' ? sampleRate : FALLBACK_SAMPLE_RATE;

const STRIKE_PARTIAL_RATIOS = [1, 2.756, 5.404, 8.933, 13.34];
const HARMONIC_PARTIAL_COUNT = 8;
const STRIKE_DECAY_SECONDS = 0.075;
const STRIKE_LIFETIME_SECONDS = 0.4;
const BLOOM_TAU_SECONDS = 1.1;
const BLOOM_MAX = 1;
const RELEASE_TAU_SECONDS = 0.32;
const STEAL_FADE_SECONDS = 0.025;
const VOICE_GAIN = 0.16;
const LIMIT_THRESHOLD = 0.85;
const STATE_INTERVAL_SAMPLES = 1024;
const MAX_VOICES_DEFAULT = 8;
const SILENCE_FLOOR = 0.0005;

const BaseProcessor =
  typeof AudioWorkletProcessor !== 'undefined'
    ? AudioWorkletProcessor
    : class {
        constructor() {
          this.port = {
            onmessage: null,
            postMessage() {
              /* replaced by tests */
            },
          };
        }
      };

function midiToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

class CrystalVoice {
  constructor(id, midi, brightness, startFrame) {
    this.id = id;
    this.midi = midi;
    this.frequency = midiToFrequency(midi);
    this.brightness = clamp01(brightness);
    this.startFrame = startFrame;
    this.stealStartFrame = -1;
    this.releaseStartFrame = -1;
    this.releasing = false;
    this.removed = false;

    this.strikePhases = STRIKE_PARTIAL_RATIOS.map((_, index) => (index * 0.37) % 1);
    this.harmonicPhases = Array.from({ length: HARMONIC_PARTIAL_COUNT }, (_, index) => (index * 0.23) % 1);

    // Chamberlin-free biquad resonator state for the bloom layer.
    this.filter = { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 };

    this.bloom = 0;
    this.releaseEnv = 1;
    this.level = 0;

    // Shaping comes from the shared harmony seam so audio, visuals and guidance
    // agree: rough chords get a tighter resonance, clear chords a fuller bloom.
    this.shaping = { qualityId: -1, roughness: 0 };
  }

  setShaping(shaping) {
    this.shaping = shaping;
  }

  setBrightness(value) {
    this.brightness = clamp01(value);
  }

  startRelease(frame) {
    if (this.releasing) return;
    this.releasing = true;
    this.releaseStartFrame = frame;
  }

  startSteal(frame) {
    this.stealStartFrame = frame;
  }

  get stealing() {
    return this.stealStartFrame >= 0;
  }

  updateFilter() {
    const q = (0.7 + 5.3 * this.bloom) * (1 - 0.3 * this.shaping.roughness);
    const w0 = (2 * Math.PI * Math.min(this.frequency * 1.5, SAMPLE_RATE * 0.45)) / SAMPLE_RATE;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    this.filter.b0 = alpha / a0;
    this.filter.b1 = 0;
    this.filter.b2 = -alpha / a0;
    this.filter.a1 = (-2 * cos) / a0;
    this.filter.a2 = (1 - alpha) / a0;
  }

  /** Produce one sample of this voice and update its exposed envelope state. */
  render(frame) {
    const age = (frame - this.startFrame) / SAMPLE_RATE;

    let strikeEnv = 0;
    let strikeSample = 0;
    if (age < STRIKE_LIFETIME_SECONDS) {
      strikeEnv = Math.exp(-age / STRIKE_DECAY_SECONDS);
      for (let index = 0; index < STRIKE_PARTIAL_RATIOS.length; index += 1) {
        const ratio = STRIKE_PARTIAL_RATIOS[index];
        const partial = index + 1;
        const tilt = Math.pow(partial, -0.85);
        const brightnessGain = 0.55 + 1.15 * this.brightness * (index / (STRIKE_PARTIAL_RATIOS.length - 1));
        this.strikePhases[index] = (this.strikePhases[index] + (this.frequency * ratio) / SAMPLE_RATE) % 1;
        strikeSample += Math.sin(2 * Math.PI * this.strikePhases[index]) * tilt * brightnessGain;
      }
    }

    if (this.releasing) {
      const releaseAge = (frame - this.releaseStartFrame) / SAMPLE_RATE;
      this.releaseEnv = Math.exp(-releaseAge / RELEASE_TAU_SECONDS);
    } else {
      this.bloom = Math.min(BLOOM_MAX, 1 - Math.exp(-age / BLOOM_TAU_SECONDS));
    }

    const bloomEnv = this.bloom * (this.releasing ? this.releaseEnv : 1);
    const shapingGain = 1 - 0.25 * this.shaping.roughness + (this.shaping.qualityId === 0 ? 0.12 : 0);
    let bloomSample = 0;
    if (bloomEnv > SILENCE_FLOOR) {
      for (let index = 0; index < HARMONIC_PARTIAL_COUNT; index += 1) {
        const partial = index + 1;
        const tilt = Math.pow(partial, -1.35);
        const brightnessGain = 0.35 + 0.9 * this.brightness;
        const presence = index === 0 ? 1 : Math.min(1, 0.25 + this.brightness * 1.4);
        this.harmonicPhases[index] = (this.harmonicPhases[index] + (this.frequency * partial) / SAMPLE_RATE) % 1;
        bloomSample += Math.sin(2 * Math.PI * this.harmonicPhases[index]) * tilt * brightnessGain * presence;
      }

      // Resonant band around the fundamental; Q rises with bloom so the note
      // gains resonance as it is held and settles at the maximum.
      const f = this.filter;
      const input = bloomSample;
      const y = f.b0 * input + f.b1 * f.x1 + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
      f.x2 = f.x1;
      f.x1 = input;
      f.y2 = f.y1;
      f.y1 = y;
      bloomSample = input * 0.45 + y * 1.1;
    }

    let stealEnv = 1;
    if (this.stealing) {
      const stealAge = (frame - this.stealStartFrame) / SAMPLE_RATE;
      stealEnv = clamp01(1 - stealAge / STEAL_FADE_SECONDS);
      if (stealEnv <= 0) this.removed = true;
    }
    if (this.releasing && this.releaseEnv <= SILENCE_FLOOR && !this.stealing) this.removed = true;

    const envelope = (strikeEnv * 0.9 + bloomEnv * 0.55) * stealEnv;
    this.level = clamp01(envelope);
    this.releasePhase = this.releasing
      ? clamp01((frame - this.releaseStartFrame) / (RELEASE_TAU_SECONDS * 4 * SAMPLE_RATE))
      : 0;

    return (strikeSample * strikeEnv * 0.9 + bloomSample * bloomEnv * 0.55 * shapingGain) * stealEnv * VOICE_GAIN;
  }
}

class CrystalVoiceProcessor extends BaseProcessor {
  constructor() {
    super();
    this.voices = [];
    this.frame = 0;
    this.maxVoices = MAX_VOICES_DEFAULT;
    this.globalBrightness = 0.35;
    this.limiterGain = 1;
    this.peak = 0;
    this.shaping = { qualityId: -1, roughness: 0 };
    this.nextVoiceId = 1;
    this.voiceStates = [];
    this.port.onmessage = (event) => this.receive(event.data);
  }

  receive(message) {
    if (message === null || typeof message !== 'object') return;
    switch (message.type) {
      case 'noteOn':
        this.noteOn(message);
        break;
      case 'noteOff':
        this.noteOff(message.id);
        break;
      case 'allNotesOff':
        for (const voice of this.voices) voice.startRelease(this.frame);
        break;
      case 'setBrightness':
        this.globalBrightness = clamp01(Number(message.value) || 0);
        for (const voice of this.voices) voice.setBrightness(this.globalBrightness);
        break;
      case 'setMaxVoices':
        this.maxVoices = Math.max(1, Math.min(32, Math.floor(Number(message.value) || MAX_VOICES_DEFAULT)));
        break;
      case 'setShaping':
        this.shaping = {
          qualityId: Number.isFinite(Number(message.qualityId)) ? Number(message.qualityId) : -1,
          roughness: Math.min(1, Math.max(0, Number(message.roughness) || 0)),
        };
        for (const voice of this.voices) voice.setShaping(this.shaping);
        break;
      case 'panic':
        this.voices = [];
        break;
      default:
        break;
    }
  }

  noteOn(message) {
    const midi = Number(message.midi);
    if (!Number.isFinite(midi)) return;
    const id = message.id !== undefined ? message.id : this.nextVoiceId++;
    const brightness = message.brightness !== undefined ? Number(message.brightness) : this.globalBrightness;

    const active = this.voices.filter((voice) => !voice.stealing);
    if (active.length >= this.maxVoices) {
      const oldest = active.reduce((candidate, voice) =>
        voice.startFrame < candidate.startFrame ? voice : candidate,
      );
      oldest.startSteal(this.frame);
      this.port.postMessage({ type: 'stolen', id: oldest.id, replacedBy: id });
    }

    const voice = new CrystalVoice(id, midi, brightness, this.frame);
    voice.setShaping(this.shaping);
    voice.updateFilter();
    this.voices.push(voice);
    this.port.postMessage({ type: 'started', id, midi, onset: this.frame / SAMPLE_RATE });
  }

  noteOff(id) {
    const voice = this.voices.find((candidate) => candidate.id === id && !candidate.stealing);
    if (voice) voice.startRelease(this.frame);
  }

  publishState() {
    const states = [];
    for (const voice of this.voices) {
      states.push({
        id: voice.id,
        midi: voice.midi,
        frequency: voice.frequency,
        onset: voice.startFrame / SAMPLE_RATE,
        level: voice.level,
        bloom: voice.bloom,
        resonance: Math.min(1, Math.max(0, (0.7 + 5.3 * voice.bloom) / 6)),
        releasePhase: voice.releasePhase ?? 0,
        releasing: voice.releasing,
        stealing: voice.stealing,
        held: !voice.releasing && !voice.stealing,
      });
    }
    this.voiceStates = states;
    this.port.postMessage({
      type: 'state',
      time: this.frame / SAMPLE_RATE,
      voices: states,
      master: { limiterGain: this.limiterGain, peak: this.peak },
    });
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const left = output[0];
    const right = output.length > 1 ? output[1] : null;
    const frames = left.length;

    for (let i = 0; i < frames; i += 1) {
      let sum = 0;
      for (const voice of this.voices) {
        if (voice.removed) continue;
        sum += voice.render(this.frame + i);
      }

      // Smooth limiting: fast attack when the sum exceeds the threshold, slow
      // recovery afterwards, then a tanh soft clip as the hard safety bound.
      const magnitude = Math.abs(sum);
      if (magnitude > this.peak) this.peak = magnitude;
      const desired = magnitude > LIMIT_THRESHOLD ? LIMIT_THRESHOLD / magnitude : 1;
      const coeff = desired < this.limiterGain ? 0.4 : 0.0006;
      this.limiterGain += (desired - this.limiterGain) * coeff;

      const sample = Math.tanh(sum * this.limiterGain);
      left[i] = sample;
      if (right) right[i] = sample;
    }

    this.frame += frames;
    this.voices = this.voices.filter((voice) => !voice.removed);

    if (this.frame % STATE_INTERVAL_SAMPLES < frames) this.publishState();

    return true;
  }
}

if (typeof registerProcessor !== 'undefined') {
  registerProcessor('crystal-voice', CrystalVoiceProcessor);
}

// Exported only when loaded as a module (tests); harmless in worklet scope
// because the worklet loader ignores module syntax only when it is absent, so
// this file intentionally avoids `export` and hangs the class off globalThis.
globalThis.__crystalVoiceProcessor = CrystalVoiceProcessor;
