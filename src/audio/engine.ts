/**
 * Main-thread audio engine.
 *
 * Owns the AudioContext lifecycle, the worklet voice node, gain staging and the
 * shared reverberant space. It never derives musical state: it forwards voice
 * state messages from the DSP to subscribers, which is what the visualization
 * reads (spec: audio-engine, "Audio state is exposed for visualization").
 */

import { buildReverbImpulse } from './reverb';

export interface VoiceState {
  readonly id: string;
  readonly midi: number;
  readonly frequency: number;
  /** Audio-clock onset in seconds (worklet time base). */
  readonly onset: number;
  /** Onset stamped on the main thread when the DSP reported the voice started. */
  readonly onsetMs: number;
  readonly level: number;
  readonly bloom: number;
  readonly resonance: number;
  readonly releasePhase: number;
  readonly releasing: boolean;
  readonly stealing: boolean;
  readonly held: boolean;
}

export interface MasterState {
  readonly limiterGain: number;
  readonly peak: number;
}

export interface AudioEngineState {
  readonly active: boolean;
  readonly maxVoices: number;
  readonly brightness: number;
}

export interface AudioEngineOptions {
  maxVoices?: number;
  brightness?: number;
}

type VoiceStateListener = (voices: readonly VoiceState[], master: MasterState) => void;
type StolenListener = (id: string) => void;

const DEFAULT_MAX_VOICES = 8;

export class AudioEngine {
  private context: AudioContext | null = null;
  private voiceNode: AudioWorkletNode | null = null;
  private convolver: ConvolverNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private readonly voiceListeners = new Set<VoiceStateListener>();
  private readonly stolenListeners = new Set<StolenListener>();
  private activationPromise: Promise<void> | null = null;
  private maxVoices = DEFAULT_MAX_VOICES;
  private brightness = 0.35;
  private readonly onsetTimes = new Map<string, number>();

  constructor(options: AudioEngineOptions = {}) {
    if (options.maxVoices !== undefined) this.maxVoices = options.maxVoices;
    if (options.brightness !== undefined) this.brightness = options.brightness;
  }

  get active(): boolean {
    return this.context !== null && this.voiceNode !== null;
  }

  get state(): AudioEngineState {
    return { active: this.active, maxVoices: this.maxVoices, brightness: this.brightness };
  }

  /** Must be called from a user gesture; safe to call repeatedly. */
  async activate(): Promise<void> {
    if (this.active) return;
    if (this.activationPromise) return this.activationPromise;

    this.activationPromise = this.createGraph().finally(() => {
      this.activationPromise = null;
    });
    return this.activationPromise;
  }

  private async createGraph(): Promise<void> {
    const AudioContextCtor: typeof AudioContext | undefined =
      globalThis.AudioContext ??
      (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) throw new Error('Web Audio is not available in this browser');

    const context = new AudioContextCtor({ latencyHint: 'interactive' });
    this.context = context;

    if (!context.audioWorklet) {
      throw new Error('AudioWorklet is not available in this browser');
    }

    await context.audioWorklet.addModule(new URL('./crystal-voice.worklet.js', import.meta.url));

    const voiceNode = new AudioWorkletNode(context, 'crystal-voice', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    this.voiceNode = voiceNode;

    // Gain staging: dry path into the limiter, wet path through the shared room.
    const dryGain = context.createGain();
    dryGain.gain.value = 0.85;
    const wetGain = context.createGain();
    wetGain.gain.value = 0.3;

    const convolver = context.createConvolver();
    const impulse = buildReverbImpulse({ sampleRate: context.sampleRate });
    const buffer = context.createBuffer(2, impulse.left.length, context.sampleRate);
    buffer.copyToChannel(new Float32Array(impulse.left), 0);
    buffer.copyToChannel(new Float32Array(impulse.right), 1);
    convolver.buffer = buffer;

    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 3;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;

    const masterGain = context.createGain();
    masterGain.gain.value = 0.9;

    voiceNode.connect(dryGain);
    dryGain.connect(limiter);
    voiceNode.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(limiter);
    limiter.connect(masterGain);
    masterGain.connect(context.destination);

    this.convolver = convolver;
    this.limiter = limiter;
    this.masterGain = masterGain;

    voiceNode.port.onmessage = (event: MessageEvent) => this.handleMessage(event.data);
    voiceNode.port.postMessage({ type: 'setMaxVoices', value: this.maxVoices });
    voiceNode.port.postMessage({ type: 'setBrightness', value: this.brightness });

    if (context.state === 'suspended') await context.resume();
  }

  private handleMessage(message: unknown): void {
    if (message === null || typeof message !== 'object') return;
    const typed = message as {
      type?: string;
      voices?: Array<Omit<VoiceState, 'onsetMs'>>;
      master?: MasterState;
      id?: string;
    };
    if (typed.type === 'started' && typeof typed.id === 'string') {
      // Stamp the onset on the render clock when the DSP confirms the voice, so
      // the visual crack and the audible strike share one timeline.
      this.onsetTimes.set(typed.id, performance.now());
    }
    if (typed.type === 'state' && Array.isArray(typed.voices)) {
      const master = typed.master ?? { limiterGain: 1, peak: 0 };
      const voices: VoiceState[] = typed.voices.map((voice) => ({
        ...voice,
        onsetMs: this.onsetTimes.get(voice.id) ?? performance.now(),
      }));
      for (const listener of this.voiceListeners) listener(voices, master);
    }
    if (typed.type === 'stolen' && typeof typed.id === 'string') {
      this.onsetTimes.delete(typed.id);
      for (const listener of this.stolenListeners) listener(typed.id);
    }
  }

  noteOn(id: string, midi: number, brightness = this.brightness): void {
    this.voiceNode?.port.postMessage({ type: 'noteOn', id, midi, brightness });
  }

  noteOff(id: string): void {
    this.voiceNode?.port.postMessage({ type: 'noteOff', id });
  }

  allNotesOff(): void {
    this.voiceNode?.port.postMessage({ type: 'allNotesOff' });
  }

  setBrightness(value: number): void {
    this.brightness = Math.min(1, Math.max(0, value));
    this.voiceNode?.port.postMessage({ type: 'setBrightness', value: this.brightness });
  }

  setMaxVoices(value: number): void {
    this.maxVoices = Math.max(1, Math.min(32, Math.floor(value)));
    this.voiceNode?.port.postMessage({ type: 'setMaxVoices', value: this.maxVoices });
  }

  /**
   * Apply shaping from the shared harmony seam (quality and roughness) to every
   * active voice, so the audio follows the same analysis as the visuals.
   */
  setShaping(shaping: { qualityId: number; roughness: number }): void {
    this.voiceNode?.port.postMessage({
      type: 'setShaping',
      qualityId: shaping.qualityId,
      roughness: shaping.roughness,
    });
  }

  onVoiceState(listener: VoiceStateListener): () => void {
    this.voiceListeners.add(listener);
    return () => {
      this.voiceListeners.delete(listener);
    };
  }

  onStolen(listener: StolenListener): () => void {
    this.stolenListeners.add(listener);
    return () => {
      this.stolenListeners.delete(listener);
    };
  }

  async dispose(): Promise<void> {
    this.voiceListeners.clear();
    this.stolenListeners.clear();
    this.voiceNode?.disconnect();
    this.convolver?.disconnect();
    this.limiter?.disconnect();
    this.masterGain?.disconnect();
    this.voiceNode = null;
    const context = this.context;
    this.context = null;
    if (context) await context.close();
  }
}
