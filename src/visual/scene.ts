/**
 * The crystalline stage.
 *
 * Builds the fixed fifths-ring structure, the tritone fracture, the instanced
 * facet layer, the two-layer guidance field and the decaying traces. Camera
 * control is constrained so the fracture stays legible; selective bloom is
 * thresholded so ignited notes glow while the ring structure stays readable.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { VoiceState } from '../audio/engine';
import type { HarmonyAnalysis } from '../harmony/harmony-model';
import { FacetRenderer } from './facets';
import { TritoneFracture } from './fracture';
import { GuidanceFieldRenderer } from './guidance';
import { CAMERA_CONSTRAINTS, OCTAVE_HEIGHT, RING_RADIUS } from './ring';
import { TraceField } from './traces';

export interface StageStats {
  readonly lastUpdateMs: number;
  readonly lastRenderMs: number;
  readonly voiceCount: number;
  readonly drawCalls: number;
}

/**
 * Selective bloom configuration. The threshold is deliberately above the
 * luminance of the ring structure and the fracture, so only ignited notes (whose
 * shader multiplies emissive output by up to ~3x) bloom.
 */
export const BLOOM_CONFIG = {
  strength: 0.42,
  radius: 0.4,
  threshold: 0.9,
} as const;

export class CrystalStage {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  readonly composer: EffectComposer;
  readonly bloomPass: UnrealBloomPass;
  readonly facets = new FacetRenderer();
  readonly guidance = new GuidanceFieldRenderer();
  readonly fracture = new TritoneFracture();
  readonly traces = new TraceField();

  private readonly ringStructure = new THREE.Group();
  private reducedMotion = false;
  private brightness = 0.35;
  private lastUpdateMs = 0;
  private lastRenderMs = 0;
  private voiceCount = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio ?? 1, 2));
    this.renderer.setSize(canvas.clientWidth || 1280, canvas.clientHeight || 720, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene.background = new THREE.Color(0x05070c);
    this.scene.fog = new THREE.FogExp2(0x05070c, 0.018);

    this.camera = new THREE.PerspectiveCamera(
      50,
      (canvas.clientWidth || 1280) / (canvas.clientHeight || 720),
      0.1,
      200,
    );
    this.camera.position.set(0, 7.2, 14.5);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.target.set(0, 0.9, 0);
    this.controls.minAzimuthAngle = CAMERA_CONSTRAINTS.minAzimuth;
    this.controls.maxAzimuthAngle = CAMERA_CONSTRAINTS.maxAzimuth;
    this.controls.minPolarAngle = CAMERA_CONSTRAINTS.minPolar;
    this.controls.maxPolarAngle = CAMERA_CONSTRAINTS.maxPolar;
    this.controls.minDistance = CAMERA_CONSTRAINTS.minDistance;
    this.controls.maxDistance = CAMERA_CONSTRAINTS.maxDistance;

    this.buildRingStructure();
    this.scene.add(this.ringStructure, this.fracture.mesh, this.facets.mesh, this.guidance.group, this.traces.mesh);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(canvas.clientWidth || 1280, canvas.clientHeight || 720),
      BLOOM_CONFIG.strength,
      BLOOM_CONFIG.radius,
      BLOOM_CONFIG.threshold,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  get stats(): StageStats {
    return {
      lastUpdateMs: this.lastUpdateMs,
      lastRenderMs: this.lastRenderMs,
      voiceCount: this.voiceCount,
      drawCalls: this.renderer.info.render.calls,
    };
  }

  private buildRingStructure(): void {
    // Fixed octave rings; nothing here depends on the tonal center.
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0x1d3346,
      transparent: true,
      opacity: 0.65,
    });
    for (const octaveOffset of [-1, 0, 1, 2]) {
      const geometry = new THREE.TorusGeometry(RING_RADIUS, 0.028, 6, 128);
      const ring = new THREE.Mesh(geometry, ringMaterial);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = octaveOffset * OCTAVE_HEIGHT;
      this.ringStructure.add(ring);
    }

    // Vertical octave axis.
    const axisGeometry = new THREE.CylinderGeometry(0.02, 0.02, OCTAVE_HEIGHT * 3.4, 6, 1);
    const axis = new THREE.Mesh(axisGeometry, new THREE.MeshBasicMaterial({ color: 0x2a4a63 }));
    axis.position.y = OCTAVE_HEIGHT * 0.5;
    this.ringStructure.add(axis);

    // Faint spokes mark the twelve fixed ring positions.
    const spokeMaterial = new THREE.LineBasicMaterial({ color: 0x16304a, transparent: true, opacity: 0.5 });
    for (let index = 0; index < 12; index += 1) {
      const angle = (index / 12) * Math.PI * 2;
      const geometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(Math.cos(angle) * (RING_RADIUS - 0.9), 0, Math.sin(angle) * (RING_RADIUS - 0.9)),
        new THREE.Vector3(Math.cos(angle) * RING_RADIUS, 0, Math.sin(angle) * RING_RADIUS),
      ]);
      this.ringStructure.add(new THREE.Line(geometry, spokeMaterial));
    }
  }

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
  }

  setBrightness(value: number): void {
    this.brightness = Math.min(1, Math.max(0, value));
  }

  /** Feed the audio engine's live voice report into the facet layer. */
  updateVoices(voices: readonly VoiceState[], now: number): void {
    const started = performance.now();
    this.voiceCount = voices.length;
    this.facets.update({
      voices,
      analysis: this.facetAnalysis ?? this.currentAnalysis,
      brightness: this.brightness,
      reducedMotion: this.reducedMotion,
      now,
    });
    this.traces.update(now, this.reducedMotion);
    this.lastUpdateMs = performance.now() - started;
  }

  private currentAnalysis: HarmonyAnalysis | null = null;
  private facetAnalysis: HarmonyAnalysis | null = null;

  /**
   * Material shown by facets. While a chord is ringing out after release the last
   * recognized chord keeps its material, so a note cools rather than changing
   * material abruptly.
   */
  setFacetAnalysis(analysis: HarmonyAnalysis | null): void {
    this.facetAnalysis = analysis;
  }

  updateAnalysis(analysis: HarmonyAnalysis, now: number): void {
    this.currentAnalysis = analysis;
    this.guidance.update(analysis, this.reducedMotion, now);
  }

  /** Leave a decaying trace for a recognized chord (called on chord changes). */
  recordChord(analysis: HarmonyAnalysis, now: number): void {
    this.traces.record(analysis, now);
  }

  render(now: number): void {
    const started = performance.now();
    this.controls.update();
    this.facets.setTime(now / 1000);
    this.guidance.update(this.currentAnalysis, this.reducedMotion, now);
    this.fracture.setTime(now / 1000);
    this.composer.render();
    this.lastRenderMs = performance.now() - started;
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  dispose(): void {
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
