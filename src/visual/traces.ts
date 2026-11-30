/**
 * Decaying traces of past chords.
 *
 * Each recognized chord leaves a faint, slowly decaying glyph on the ring so a
 * session accumulates a visible artifact. Traces are capped, kept well below the
 * brightness of active notes, and never drawn over them, so the current chord
 * stays readable.
 */

import * as THREE from 'three';
import type { HarmonyAnalysis } from '../harmony/harmony-model';
import { ringPositionFor } from './ring';
import { TRACE_FRAGMENT_SHADER, TRACE_VERTEX_SHADER } from './shaders';

export const TRACE_CAPACITY = 24;
export const TRACE_LIFETIME_SECONDS = 26;
export const TRACE_MAX_ALPHA = 0.16;

/** Faintness curve for a trace of the given age. */
export function traceAlpha(ageSeconds: number, intensity = 1): number {
  const decay = Math.min(1, Math.max(0, 1 - ageSeconds / TRACE_LIFETIME_SECONDS));
  return decay * decay * Math.min(1, Math.max(0, intensity)) * TRACE_MAX_ALPHA;
}

export interface TraceRecord {
  readonly ringIndex: number;
  readonly bornAt: number;
  readonly qualityId: number;
  readonly intensity: number;
}

export class TraceField {
  readonly mesh: THREE.InstancedMesh;
  readonly capacity = TRACE_CAPACITY;
  private readonly traceAttribute: THREE.InstancedBufferAttribute;
  private readonly material: THREE.ShaderMaterial;
  private readonly records: TraceRecord[] = [];

  constructor() {
    const geometry = new THREE.RingGeometry(0.3, 0.52, 24);
    this.traceAttribute = new THREE.InstancedBufferAttribute(new Float32Array(TRACE_CAPACITY * 4), 4);
    geometry.setAttribute('aTrace', this.traceAttribute);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uTraceLifetime: { value: TRACE_LIFETIME_SECONDS },
      },
      vertexShader: TRACE_VERTEX_SHADER,
      fragmentShader: TRACE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.mesh = new THREE.InstancedMesh(geometry, this.material, TRACE_CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'chord-traces';

    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < TRACE_CAPACITY; i += 1) this.mesh.setMatrixAt(i, zero);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  get recordCount(): number {
    return this.records.length;
  }

  get activeTraces(): readonly TraceRecord[] {
    return this.records;
  }

  /** Leave a trace for the recognized chord in the analysis. */
  record(analysis: HarmonyAnalysis, now: number): void {
    if (analysis.chord.match === null || analysis.heldPitchClasses.length === 0) return;
    const bornAt = now / 1000;
    const qualityId = analysis.material === 'clear-crystal' ? 0
      : analysis.material === 'obsidian' ? 1
        : analysis.material === 'fractured' ? 2
          : analysis.material === 'prismatic' ? 3
            : 4;
    const intensity = 0.55 + 0.45 * Math.min(1, analysis.heldPitchClasses.length / 4);
    for (const pitchClass of analysis.heldPitchClasses) {
      this.records.push({
        ringIndex: ringPositionFor(pitchClass, 4).ringIndex,
        bornAt,
        qualityId,
        intensity,
      });
    }
    while (this.records.length > TRACE_CAPACITY) this.records.shift();
    this.update(now, false);
  }

  /** Refresh trace decay. Traces fade out and are dropped when spent. */
  update(now: number, reducedMotion: boolean): void {
    const seconds = now / 1000;
    this.material.uniforms.uTime = { value: seconds };

    for (let i = this.records.length - 1; i >= 0; i -= 1) {
      const record = this.records[i] as TraceRecord;
      if (traceAlpha(seconds - record.bornAt, record.intensity) <= 0.001) this.records.splice(i, 1);
    }

    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    const quaternion = new THREE.Quaternion();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);

    for (let i = 0; i < TRACE_CAPACITY; i += 1) {
      const record = this.records[i];
      if (record === undefined) {
        this.mesh.setMatrixAt(i, zero);
        continue;
      }
      const ring = ringPositionFor(record.ringIndex, 4);
      // Traces sit slightly below the ring plane so active notes stay on top.
      position.set(ring.position.x, ring.position.y - 0.12, ring.position.z);
      quaternion.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
      const age = seconds - record.bornAt;
      const grow = reducedMotion ? 1 : 1 + 0.25 * Math.min(1, age / 4);
      scale.setScalar(grow);
      matrix.compose(position, quaternion, scale);
      this.mesh.setMatrixAt(i, matrix);
      this.traceAttribute.setXYZW(i, record.bornAt, record.qualityId, record.intensity, reducedMotion ? 1 : 0);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    this.traceAttribute.needsUpdate = true;
  }
}
