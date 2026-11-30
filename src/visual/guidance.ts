/**
 * Two-layer harmonic guidance field.
 *
 * Harmonic relation and acoustic roughness are rendered as two separate,
 * structurally different signals: smooth rounded arcs for harmonic relation and
 * hard angular spikes for roughness. They are never blended into one value, so a
 * position that is harmonically near but acoustically rough shows both.
 *
 * The tonal-center marker is a separate object placed on the fixed ring; the ring
 * itself never rotates.
 */

import * as THREE from 'three';
import type { HarmonyAnalysis } from '../harmony/harmony-model';
import { ringPositionFor } from './ring';
import {
  HARMONIC_FIELD_FRAGMENT_SHADER,
  HARMONIC_FIELD_VERTEX_SHADER,
  ROUGHNESS_FIELD_FRAGMENT_SHADER,
  ROUGHNESS_FIELD_VERTEX_SHADER,
} from './shaders';

export const FIELD_LAYER_KIND = {
  harmonic: 'smooth-arc',
  roughness: 'angular-spike',
} as const;

export interface FieldWrite {
  readonly ringIndex: number;
  readonly harmonicRelation: number;
  readonly roughness: number;
}

export class GuidanceFieldRenderer {
  readonly group: THREE.Group;
  readonly harmonicMesh: THREE.InstancedMesh;
  readonly roughnessMesh: THREE.InstancedMesh;
  readonly tonalCenterMarker: THREE.Mesh;
  private readonly harmonicField: THREE.InstancedBufferAttribute;
  private readonly harmonicFlags: THREE.InstancedBufferAttribute;
  private readonly roughnessField: THREE.InstancedBufferAttribute;
  private readonly roughnessFlags: THREE.InstancedBufferAttribute;
  private readonly harmonicMaterial: THREE.ShaderMaterial;
  private readonly roughnessMaterial: THREE.ShaderMaterial;
  private readonly markerMaterial: THREE.MeshBasicMaterial;
  private readonly lastField: FieldWrite[] = [];
  private lastTonalCenter: number | null = null;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'guidance-field';

    const harmonicGeometry = new THREE.TorusGeometry(0.26, 0.03, 6, 24);
    this.harmonicField = new THREE.InstancedBufferAttribute(new Float32Array(12 * 2), 2);
    this.harmonicFlags = new THREE.InstancedBufferAttribute(new Float32Array(12 * 4), 4);
    harmonicGeometry.setAttribute('aField', this.harmonicField);
    harmonicGeometry.setAttribute('aFlags', this.harmonicFlags);

    this.harmonicMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: HARMONIC_FIELD_VERTEX_SHADER,
      fragmentShader: HARMONIC_FIELD_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.harmonicMesh = new THREE.InstancedMesh(harmonicGeometry, this.harmonicMaterial, 12);
    this.harmonicMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.harmonicMesh.frustumCulled = false;
    this.harmonicMesh.name = 'harmonic-relation';

    const roughnessGeometry = new THREE.ConeGeometry(0.075, 0.8, 4, 1, true);
    this.roughnessField = new THREE.InstancedBufferAttribute(new Float32Array(12 * 2), 2);
    this.roughnessFlags = new THREE.InstancedBufferAttribute(new Float32Array(12 * 4), 4);
    roughnessGeometry.setAttribute('aField', this.roughnessField);
    roughnessGeometry.setAttribute('aFlags', this.roughnessFlags);

    this.roughnessMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: ROUGHNESS_FIELD_VERTEX_SHADER,
      fragmentShader: ROUGHNESS_FIELD_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.roughnessMesh = new THREE.InstancedMesh(roughnessGeometry, this.roughnessMaterial, 12);
    this.roughnessMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.roughnessMesh.frustumCulled = false;
    this.roughnessMesh.name = 'acoustic-roughness';

    this.markerMaterial = new THREE.MeshBasicMaterial({
      color: 0xdff3ff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.tonalCenterMarker = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), this.markerMaterial);
    this.tonalCenterMarker.name = 'tonal-center-marker';
    this.tonalCenterMarker.visible = false;

    this.group.add(this.harmonicMesh, this.roughnessMesh, this.tonalCenterMarker);

    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < 12; i += 1) {
      this.harmonicMesh.setMatrixAt(i, zero);
      this.roughnessMesh.setMatrixAt(i, zero);
    }
  }

  get fieldWrites(): readonly FieldWrite[] {
    return this.lastField;
  }

  get tonalCenter(): number | null {
    return this.lastTonalCenter;
  }

  update(analysis: HarmonyAnalysis | null, reducedMotion: boolean, now: number): void {
    this.lastField.length = 0;
    const field = analysis?.field ?? [];
    const empty = field.length === 0 || field.every((entry) => entry.harmonicRelation === 0 && entry.roughness === 0);

    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    const quaternion = new THREE.Quaternion();

    for (let ringIndex = 0; ringIndex < 12; ringIndex += 1) {
      const entry = field[ringIndex];
      const harmonic = entry?.harmonicRelation ?? 0;
      const roughness = entry?.roughness ?? 0;
      const ring = ringPositionFor(entry?.pitchClass ?? 0, 4);

      if (empty) {
        matrix.makeScale(0, 0, 0);
        this.harmonicMesh.setMatrixAt(ringIndex, matrix);
        this.roughnessMesh.setMatrixAt(ringIndex, matrix);
        continue;
      }

      // Harmonic arcs sit flat on the ring plane.
      position.set(ring.position.x, ring.position.y + 0.06, ring.position.z);
      quaternion.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
      scale.setScalar(0.45 + 0.65 * harmonic);
      matrix.compose(position, quaternion, scale);
      this.harmonicMesh.setMatrixAt(ringIndex, matrix);

      // Roughness spikes stand outward at the same position.
      const outward = 1.18;
      position.set(ring.position.x * outward, ring.position.y + 0.42, ring.position.z * outward);
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -ring.angle);
      scale.set(0.8, 0.5 + 1.6 * roughness, 0.8);
      matrix.compose(position, quaternion, scale);
      this.roughnessMesh.setMatrixAt(ringIndex, matrix);

      this.harmonicField.setXY(ringIndex, harmonic, roughness);
      this.harmonicFlags.setXYZW(ringIndex, ringIndex, empty ? 0 : 1, reducedMotion ? 1 : 0, analysis?.tonalCenter ?? -1);
      this.roughnessField.setXY(ringIndex, harmonic, roughness);
      this.roughnessFlags.setXYZW(ringIndex, ringIndex, empty ? 0 : 1, reducedMotion ? 1 : 0, analysis?.tonalCenter ?? -1);

      this.lastField.push({ ringIndex, harmonicRelation: harmonic, roughness });
    }

    this.harmonicMesh.instanceMatrix.needsUpdate = true;
    this.roughnessMesh.instanceMatrix.needsUpdate = true;
    this.harmonicField.needsUpdate = true;
    this.roughnessField.needsUpdate = true;
    this.harmonicFlags.needsUpdate = true;
    this.roughnessFlags.needsUpdate = true;

    const tonalCenter = analysis?.tonalCenter ?? null;
    this.lastTonalCenter = tonalCenter;
    if (tonalCenter === null || empty) {
      this.tonalCenterMarker.visible = false;
    } else {
      const ring = ringPositionFor(tonalCenter, 4);
      this.tonalCenterMarker.position.set(ring.position.x, ring.position.y + 0.95, ring.position.z);
      this.tonalCenterMarker.visible = true;
      const pulse = reducedMotion ? 1 : 0.9 + 0.1 * Math.sin(now * 0.004);
      this.tonalCenterMarker.scale.setScalar(pulse);
    }

    this.harmonicMaterial.uniforms.uTime = { value: now / 1000 };
    this.roughnessMaterial.uniforms.uTime = { value: now / 1000 };
  }
}
