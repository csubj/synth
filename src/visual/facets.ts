/**
 * Instanced facet renderer.
 *
 * One instanced mesh carries every ignited note. Animation lives in the shader;
 * the CPU only uploads per-instance parameters, so the per-frame cost is bounded
 * by the fixed instance capacity and does not scale with voice count beyond the
 * voices actually reported by the audio engine.
 *
 * The state written here comes straight from the audio engine's voice report
 * (level, bloom, release phase), so the crack cannot drift out of sync with the
 * audible strike.
 */

import * as THREE from 'three';
import type { VoiceState } from '../audio/engine';
import type { HarmonyAnalysis } from '../harmony/harmony-model';
import { materialFor, qualityIdForKind } from './materials';
import { ringPositionForMidi } from './ring';
import { FACET_FRAGMENT_SHADER, FACET_VERTEX_SHADER } from './shaders';

export const FACET_CAPACITY = 16;

export interface FacetUpdateInput {
  readonly voices: readonly VoiceState[];
  readonly analysis: HarmonyAnalysis | null;
  readonly brightness: number;
  readonly reducedMotion: boolean;
  readonly now: number;
}

export interface FacetWrite {
  readonly id: string;
  readonly level: number;
  readonly bloom: number;
  readonly releasePhase: number;
  readonly qualityId: number;
  readonly ignitionAge: number;
}
export class FacetRenderer {
  readonly mesh: THREE.InstancedMesh;
  readonly capacity: number;
  private readonly params: THREE.InstancedBufferAttribute;
  private readonly materials: THREE.InstancedBufferAttribute;
  private readonly flags: THREE.InstancedBufferAttribute;
  private readonly shaderMaterial: THREE.ShaderMaterial;
  private readonly lastWrites = new Map<string, FacetWrite>();

  constructor(capacity = FACET_CAPACITY) {
    this.capacity = capacity;
    const geometry = new THREE.OctahedronGeometry(0.52, 0);
    this.params = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.materials = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.flags = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    geometry.setAttribute('aParams', this.params);
    geometry.setAttribute('aMaterial', this.materials);
    geometry.setAttribute('aFlags', this.flags);

    this.shaderMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: FACET_VERTEX_SHADER,
      fragmentShader: FACET_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.mesh = new THREE.InstancedMesh(geometry, this.shaderMaterial, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'facets';

    // Park every instance at zero scale until a voice claims it.
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i += 1) this.mesh.setMatrixAt(i, zero);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  get material(): THREE.ShaderMaterial {
    return this.shaderMaterial;
  }

  /** Parameters written for each voice in the most recent update. */
  get writes(): readonly FacetWrite[] {
    return [...this.lastWrites.values()];
  }

  /** Raw instance attributes, used by verification tests. */
  readInstance(index: number): {
    params: [number, number, number, number];
    material: [number, number, number, number];
    flags: [number, number, number, number];
  } {
    const read = (attribute: THREE.InstancedBufferAttribute): [number, number, number, number] => [
      attribute.array[index * 4] as number,
      attribute.array[index * 4 + 1] as number,
      attribute.array[index * 4 + 2] as number,
      attribute.array[index * 4 + 3] as number,
    ];
    return {
      params: read(this.params),
      material: read(this.materials),
      flags: read(this.flags),
    };
  }

  update(input: FacetUpdateInput): void {
    const { voices, analysis, brightness, reducedMotion, now } = input;
    const qualityId = analysis === null ? qualityIdForKind('frosted') : qualityIdForKind(analysis.material);
    const material = materialFor(analysis?.material ?? 'frosted');
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    const quaternion = new THREE.Quaternion();

    this.lastWrites.clear();
    const count = Math.min(this.capacity, voices.length);

    for (let index = 0; index < count; index += 1) {
      const voice = voices[index] as VoiceState;
      const ring = ringPositionForMidi(voice.midi);
      position.set(ring.position.x, ring.position.y, ring.position.z);
      const ignition = Math.max(0, now - voice.onsetMs) / 1000;
      const growth = 0.7 + 0.45 * Math.min(1, ignition / 0.12);
      scale.setScalar(growth);
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ring.angle);
      matrix.compose(position, quaternion, scale);
      this.mesh.setMatrixAt(index, matrix);

      this.params.setXYZW(index, voice.bloom, voice.level, voice.releasePhase, brightness);
      this.materials.setXYZW(
        index,
        material.interiorGlow,
        material.edgeLight,
        material.crackAmount,
        material.spectralSplit,
      );
      this.flags.setXYZW(index, ignition, qualityId, 1, reducedMotion ? 1 : 0);

      this.lastWrites.set(voice.id, {
        id: voice.id,
        level: voice.level,
        bloom: voice.bloom,
        releasePhase: voice.releasePhase,
        qualityId,
        ignitionAge: ignition,
      });
    }

    // Park unused instances.
    for (let index = count; index < this.capacity; index += 1) {
      matrix.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(index, matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    this.params.needsUpdate = true;
    this.materials.needsUpdate = true;
    this.flags.needsUpdate = true;
  }

  setTime(seconds: number): void {
    this.shaderMaterial.uniforms.uTime = { value: seconds };
  }
}
