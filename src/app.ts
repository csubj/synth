/**
 * Instrument wiring.
 *
 * Single composition root: audio engine, shared harmony seam, keyboard
 * controller, stage and UI. Audio shaping, facet material and the guidance field
 * all consume the same HarmonyAnalysis, so they cannot disagree.
 */

import { AudioEngine, type VoiceState } from './audio/engine';
import { chordKey } from './harmony/chords';
import { createHarmonyModel, type HarmonyAnalysis } from './harmony/harmony-model';
import { KeyboardController, type HeldSnapshot, type KeyboardSink } from './input/keyboard';
import { pitchClassForMidi } from './input/mapping';
import type { RolloverAdvice } from './input/rollover';
import { ActivationGate } from './ui/activation-gate';
import { Hud } from './ui/hud';
import { KeyBindingOverlay } from './ui/overlay';
import { qualityIdForKind } from './visual/materials';
import { ReducedMotionController } from './visual/reduced-motion';
import { CrystalStage } from './visual/scene';

export interface InstrumentHandles {
  readonly engine: AudioEngine;
  readonly keyboard: KeyboardController;
  readonly stage: CrystalStage;
  dispose(): void;
}

function requireElement<T extends Element>(doc: Document, selector: string): T {
  const element = doc.querySelector<T>(selector);
  if (element === null) throw new Error(`Missing required element: ${selector}`);
  return element;
}

export function startInstrument(doc: Document = document): InstrumentHandles {
  const canvas = requireElement<HTMLCanvasElement>(doc, '#stage');
  const gateView = requireElement<HTMLElement>(doc, '#activation-gate');
  const overlayView = requireElement<HTMLElement>(doc, '#binding-overlay');
  const chordView = requireElement<HTMLElement>(doc, '#hud-chord');
  const fieldView = requireElement<HTMLElement>(doc, '#hud-field');
  const statusView = requireElement<HTMLElement>(doc, '#hud-status');
  const helpButton = doc.querySelector<HTMLButtonElement>('#help-button');

  const engine = new AudioEngine({ maxVoices: 8 });
  const harmony = createHarmonyModel();
  const reducedMotion = new ReducedMotionController();
  const gate = new ActivationGate(gateView);
  const overlay = new KeyBindingOverlay(overlayView);
  const hud = new Hud({ chord: chordView, field: fieldView, status: statusView });
  const stage = new CrystalStage(canvas);

  let lastAnalysis: HarmonyAnalysis | null = null;
  let lastHeld: HeldSnapshot | null = null;
  let lastRollover: RolloverAdvice | null = null;
  let lastTraceKey = '';
  let latestVoices: readonly VoiceState[] = [];
  let facetAnalysis: HarmonyAnalysis | null = null;

  const updateHud = (): void => {
    hud.update({
      analysis: lastAnalysis,
      held: lastHeld,
      rollover: lastRollover,
      reducedMotion: reducedMotion.enabled,
    });
  };

  const sink: KeyboardSink = {
    ensureAudio: async () => {
      await engine.activate();
      gate.setActive(engine.active);
    },
    isAudioActive: () => engine.active,
    noteOn: (id, midi, brightness) => engine.noteOn(id, midi, brightness),
    noteOff: (id) => engine.noteOff(id),
    allNotesOff: () => engine.allNotesOff(),
    setBrightness: (value) => {
      engine.setBrightness(value);
      stage.setBrightness(value);
    },
    heldChanged: (snapshot) => {
      lastHeld = snapshot;
      const bassMidi = snapshot.midiNotes[0];
      const analysis = harmony.analyze(
        snapshot.pitchClasses,
        bassMidi === undefined ? undefined : pitchClassForMidi(bassMidi),
      );
      lastAnalysis = analysis;

      // Audio consumes the same analysis the visuals do.
      engine.setShaping({
        qualityId: qualityIdForKind(analysis.material),
        roughness: analysis.roughness,
      });
      stage.setBrightness(snapshot.brightness);
      stage.updateAnalysis(analysis, performance.now());
      if (analysis.heldPitchClasses.length > 0) {
        facetAnalysis = analysis;
        stage.setFacetAnalysis(facetAnalysis);
      }

      if (analysis.chord.match !== null && analysis.heldPitchClasses.length > 0) {
        const key = chordKey(analysis.heldPitchClasses);
        if (key !== lastTraceKey) {
          lastTraceKey = key;
          stage.recordChord(analysis, performance.now());
        }
      } else if (analysis.heldPitchClasses.length === 0) {
        lastTraceKey = '';
      }

      updateHud();
    },
    transposeChanged: () => updateHud(),
    overlayToggle: () => {
      overlay.toggle();
    },
    reducedMotionToggle: () => {
      reducedMotion.toggle();
    },
    rolloverChanged: (advice) => {
      lastRollover = advice;
      updateHud();
    },
    activationStateChanged: (active) => {
      gate.setActive(active);
    },
  };

  const keyboard = new KeyboardController(sink);
  keyboard.setVoiceLimit(engine.state.maxVoices);
  const detachKeyboard = keyboard.attach(globalThis);

  const unsubscribeVoices = engine.onVoiceState((voices) => {
    latestVoices = voices;
    if (voices.length === 0) {
      // Nothing left ringing: facets can drop the retained chord material.
      facetAnalysis = lastAnalysis;
      stage.setFacetAnalysis(facetAnalysis);
    }
    stage.updateVoices(voices, performance.now());
  });
  const unsubscribeStolen = engine.onStolen((id) => keyboard.handleStolen(id));
  const unsubscribeReducedMotion = reducedMotion.subscribe((enabled) => {
    stage.setReducedMotion(enabled);
    updateHud();
  });
  stage.setReducedMotion(reducedMotion.enabled);

  const onResize = (): void => {
    stage.resize(canvas.clientWidth, canvas.clientHeight);
  };
  globalThis.addEventListener('resize', onResize);

  const onHelpClick = (): void => {
    overlay.toggle();
  };
  helpButton?.addEventListener('click', onHelpClick);

  let frameHandle = 0;
  const frame = (now: number): void => {
    stage.updateVoices(latestVoices, now);
    stage.render(now);
    frameHandle = globalThis.requestAnimationFrame(frame);
  };
  frameHandle = globalThis.requestAnimationFrame(frame);

  updateHud();

  return {
    engine,
    keyboard,
    stage,
    dispose: () => {
      globalThis.cancelAnimationFrame(frameHandle);
      globalThis.removeEventListener('resize', onResize);
      helpButton?.removeEventListener('click', onHelpClick);
      unsubscribeVoices();
      unsubscribeStolen();
      unsubscribeReducedMotion();
      reducedMotion.dispose();
      detachKeyboard();
      stage.dispose();
      void engine.dispose();
    },
  };
}
