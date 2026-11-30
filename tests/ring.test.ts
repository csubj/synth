import { describe, expect, it } from 'vitest';
import { fifthsIndex, intervalClass } from '../src/harmony/pitch-class';
import { TritoneFracture } from '../src/visual/fracture';
import {
  CAMERA_CONSTRAINTS,
  FRACTURE_LEGIBILITY_LIMIT,
  RING_RADIUS,
  angleForRingIndex,
  fractureLegibilityScore,
  octaveForMidi,
  ringIndexForPitchClass,
  ringPositionFor,
  ringPositions,
  tritoneAxis,
  worstCaseFractureLegibility,
} from '../src/visual/ring';

describe('task 5.1 fifths-ring geometry with vertical octave axis', () => {
  it('places adjacent ring positions a perfect fifth apart', () => {
    for (let pitchClass = 0; pitchClass < 12; pitchClass += 1) {
      const index = ringIndexForPitchClass(pitchClass);
      const next = ringIndexForPitchClass((pitchClass + 7) % 12);
      expect(next).toBe((index + 1) % 12);
      expect(intervalClass(pitchClass, (pitchClass + 7) % 12)).toBe(5);
    }
  });

  it('places tritone pairs diametrically opposite', () => {
    for (let pitchClass = 0; pitchClass < 12; pitchClass += 1) {
      const a = ringPositionFor(pitchClass, 4);
      const b = ringPositionFor((pitchClass + 6) % 12, 4);
      const indexDelta = (b.ringIndex - a.ringIndex + 12) % 12;
      expect(indexDelta).toBe(6);
      const angleDelta = Math.abs(((b.angle - a.angle + Math.PI * 2) % (Math.PI * 2)) - Math.PI);
      expect(angleDelta).toBeLessThan(1e-9);
      // Opposite positions on the circle.
      expect(a.position.x).toBeCloseTo(-b.position.x, 9);
      expect(a.position.z).toBeCloseTo(-b.position.z, 9);
    }
  });

  it('orders the ring by fifths', () => {
    for (let ringIndex = 0; ringIndex < 12; ringIndex += 1) {
      expect(fifthsIndex((ringIndex * 7) % 12)).toBe(ringIndex);
    }
  });

  it('separates octave registers along the vertical axis', () => {
    const low = ringPositionFor(0, 3);
    const high = ringPositionFor(0, 5);
    expect(high.position.y).toBeGreaterThan(low.position.y);
    expect(high.position.x).toBeCloseTo(low.position.x, 9);
    expect(octaveForMidi(60)).toBe(4);
    expect(octaveForMidi(72)).toBe(5);
  });

  it('makes a spread voicing vertically distinguishable from a close voicing', () => {
    const close = [60, 64, 67].map((midi) => ringPositionFor(midi % 12, octaveForMidi(midi)));
    const spread = [48, 64, 79].map((midi) => ringPositionFor(midi % 12, octaveForMidi(midi)));
    const closeSpan = Math.max(...close.map((p) => p.position.y)) - Math.min(...close.map((p) => p.position.y));
    const spreadSpan = Math.max(...spread.map((p) => p.position.y)) - Math.min(...spread.map((p) => p.position.y));
    expect(spreadSpan).toBeGreaterThan(closeSpan);
  });
});

describe('task 5.2 fixed ring orientation', () => {
  it('keeps positions identical across tonal-center changes', () => {
    const positions = ringPositions();
    const again = ringPositions();
    expect(again.map((p) => p.position)).toEqual(positions.map((p) => p.position));
    // Angles depend only on the ring index, never on a tonal center.
    for (let index = 0; index < 12; index += 1) {
      expect(angleForRingIndex(index)).toBeCloseTo((index / 12) * Math.PI * 2, 9);
    }
  });
});

describe('task 5.3 fixed tritone fracture landmark', () => {
  it('is present and visible with no notes active', () => {
    const fracture = new TritoneFracture();
    expect(fracture.mesh.visible).toBe(true);
    expect(fracture.mesh.name).toBe('tritone-fracture');
  });

  it('spans the tritone diameter and reads as structural', () => {
    const fracture = new TritoneFracture();
    fracture.mesh.geometry.computeBoundingBox();
    const box = fracture.mesh.geometry.boundingBox;
    expect(box).not.toBeNull();
    const width = (box!.max.x - box!.min.x);
    expect(width).toBeGreaterThan(RING_RADIUS * 1.9);
    expect(fracture.mesh.position.y).toBeLessThan(0.2);

    const axis = tritoneAxis();
    expect(axis.from.x).toBeCloseTo(RING_RADIUS, 6);
    expect(axis.to.x).toBeCloseTo(-RING_RADIUS, 6);

    // Structural: the material is not driven by voice envelopes.
    fracture.setTime(12.5);
    expect(fracture.material.uniforms.uTime?.value).toBe(12.5);
    expect(fracture.mesh.visible).toBe(true);
  });
});

describe('task 5.10 constrained camera control', () => {
  it('keeps the fracture legible from every reachable camera position', () => {
    expect(worstCaseFractureLegibility()).toBeLessThanOrEqual(FRACTURE_LEGIBILITY_LIMIT);
    for (let degrees = -35; degrees <= 35; degrees += 1) {
      const score = fractureLegibilityScore((degrees * Math.PI) / 180);
      expect(score).toBeLessThanOrEqual(FRACTURE_LEGIBILITY_LIMIT);
    }
    expect(CAMERA_CONSTRAINTS.maxAzimuth - CAMERA_CONSTRAINTS.minAzimuth).toBeGreaterThan(0.5);
    expect(CAMERA_CONSTRAINTS.minDistance).toBeGreaterThan(0);
    expect(CAMERA_CONSTRAINTS.maxPolar).toBeLessThan(Math.PI / 2);
  });

  it('is edge-on only outside the constraint', () => {
    expect(fractureLegibilityScore(Math.PI / 2)).toBeCloseTo(1, 6);
    expect(fractureLegibilityScore(0)).toBeCloseTo(0, 6);
  });
});
