/**
 * The fixed tritone fracture landmark.
 *
 * A permanent structural scar across the ring's tritone diameter. It exists with
 * or without notes, is never animated by a voice envelope, and reads as part of
 * the stage rather than as an active note effect.
 */

import * as THREE from 'three';
import { RING_RADIUS, tritoneAxis } from './ring';
import { FRACTURE_FRAGMENT_SHADER, FRACTURE_VERTEX_SHADER } from './shaders';

export class TritoneFracture {
  readonly mesh: THREE.Mesh;
  readonly axis: ReturnType<typeof tritoneAxis>;

  constructor() {
    this.axis = tritoneAxis();
    const width = RING_RADIUS * 2;
    const depth = 0.62;
    const geometry = new THREE.PlaneGeometry(width, depth, 64, 3);
    geometry.rotateX(-Math.PI / 2);

    // Deterministic jitter per vertex so the scar looks torn but never moves.
    const positions = geometry.getAttribute('position');
    const jitter = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      const seed = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
      const value = seed - Math.floor(seed);
      jitter[i * 3] = (value - 0.5) * 0.4;
      jitter[i * 3 + 1] = (value - 0.5) * 0.2;
      jitter[i * 3 + 2] = (value - 0.5) * 0.4;
    }
    geometry.setAttribute('aJitter', new THREE.BufferAttribute(jitter, 3));

    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: FRACTURE_VERTEX_SHADER,
      fragmentShader: FRACTURE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'tritone-fracture';
    this.mesh.position.y = 0.02;
    // The fracture axis is the C-F# diameter along X, so the plane needs no
    // rotation: PlaneGeometry rotated into XZ already spans that diameter.
    this.mesh.visible = true;
  }

  get material(): THREE.ShaderMaterial {
    return this.mesh.material as THREE.ShaderMaterial;
  }

  setTime(seconds: number): void {
    this.material.uniforms.uTime = { value: seconds };
  }
}
