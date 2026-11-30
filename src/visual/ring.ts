/**
 * Fixed fifths-ring geometry.
 *
 * Pitch class determines the angle, ordered by ascending fifths, so adjacent
 * positions are a perfect fifth and tritone pairs are diametrically opposite.
 * Register determines height on the vertical octave axis. The ring orientation
 * is fixed: nothing here depends on the tonal center, so spatial memory of where
 * notes live is preserved.
 */

import { fifthsIndex, modulo12, pitchClassAtFifthsIndex } from '../harmony/pitch-class';

export const RING_RADIUS = 6.5;
export const OCTAVE_HEIGHT = 1.75;
export const REFERENCE_OCTAVE = 4;
export const RING_POSITION_COUNT = 12;

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface RingPosition {
  readonly ringIndex: number;
  readonly pitchClass: number;
  readonly octave: number;
  readonly angle: number;
  readonly position: Vec3;
}

/** Position of a pitch class on the fixed fifths ring (0 = C, 1 = G, ...). */
export function ringIndexForPitchClass(pitchClass: number): number {
  return fifthsIndex(pitchClass);
}

export function pitchClassForRingIndex(ringIndex: number): number {
  return pitchClassAtFifthsIndex(ringIndex);
}

/** Angle in radians; fixed, independent of any tonal center. */
export function angleForRingIndex(ringIndex: number): number {
  return (modulo12(ringIndex) / RING_POSITION_COUNT) * Math.PI * 2;
}

/** Scientific octave number for a MIDI note (C4 = MIDI 60 → 4). */
export function octaveForMidi(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

export function pitchClassForMidi(midi: number): number {
  return modulo12(midi);
}

/** World position for a pitch class at a register. */
export function ringPositionFor(pitchClass: number, octave: number, radius = RING_RADIUS): RingPosition {
  const ringIndex = ringIndexForPitchClass(pitchClass);
  const angle = angleForRingIndex(ringIndex);
  return {
    ringIndex,
    pitchClass: modulo12(pitchClass),
    octave,
    angle,
    position: {
      x: Math.cos(angle) * radius,
      y: (octave - REFERENCE_OCTAVE) * OCTAVE_HEIGHT,
      z: Math.sin(angle) * radius,
    },
  };
}

export function ringPositionForMidi(midi: number, radius = RING_RADIUS): RingPosition {
  return ringPositionFor(pitchClassForMidi(midi), octaveForMidi(midi), radius);
}

/** All twelve fixed ring positions at the reference octave. */
export function ringPositions(): RingPosition[] {
  return Array.from({ length: RING_POSITION_COUNT }, (_, ringIndex) =>
    ringPositionFor(pitchClassForRingIndex(ringIndex), REFERENCE_OCTAVE),
  );
}

/**
 * The fixed tritone fracture axis. C and F# are diametrically opposite on the
 * ring; the fracture is a permanent structural scar across that diameter.
 */
export function tritoneAxis(): { readonly from: Vec3; readonly to: Vec3; readonly axis: Vec3 } {
  const c = ringPositionFor(0, REFERENCE_OCTAVE);
  const fSharp = ringPositionFor(6, REFERENCE_OCTAVE);
  return {
    from: c.position,
    to: fSharp.position,
    axis: { x: fSharp.position.x - c.position.x, y: 0, z: fSharp.position.z - c.position.z },
  };
}

export interface CameraConstraint {
  readonly minAzimuth: number;
  readonly maxAzimuth: number;
  readonly minPolar: number;
  readonly maxPolar: number;
  readonly minDistance: number;
  readonly maxDistance: number;
}

/**
 * Camera control is constrained to an arc that keeps the tritone fracture
 * legible: the view direction never becomes edge-on to the fracture axis.
 */
export const CAMERA_CONSTRAINTS: CameraConstraint = {
  minAzimuth: (-35 * Math.PI) / 180,
  maxAzimuth: (35 * Math.PI) / 180,
  minPolar: 0.55,
  maxPolar: 1.25,
  minDistance: 11,
  maxDistance: 20,
};

/**
 * How edge-on the fracture is for a given camera azimuth: 0 means broadside
 * (fully legible), 1 means edge-on (invisible).
 */
export function fractureLegibilityScore(azimuth: number): number {
  // OrbitControls azimuth 0 places the camera on +Z; the fracture axis is +X.
  return Math.abs(Math.sin(azimuth));
}

/** Worst (highest) legibility score reachable within the constraint. */
export function worstCaseFractureLegibility(constraint: CameraConstraint = CAMERA_CONSTRAINTS): number {
  return Math.max(
    fractureLegibilityScore(constraint.minAzimuth),
    fractureLegibilityScore(constraint.maxAzimuth),
  );
}

export const FRACTURE_LEGIBILITY_LIMIT = 0.7;
