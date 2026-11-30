import { describe, expect, it } from 'vitest';
import { buildReverbImpulse, impulseTailEnergy } from '../src/audio/reverb';

describe('task 3.6 shared reverberant space', () => {
  it('produces a tail that continues well past the strike window', () => {
    const impulse = buildReverbImpulse({ sampleRate: 48000, seconds: 2.6 });
    expect(impulse.left.length).toBeGreaterThan(48000);
    expect(impulseTailEnergy(impulse, 0.1)).toBeGreaterThan(0);
    expect(impulseTailEnergy(impulse, 1)).toBeGreaterThan(0);
  });

  it('decays over time rather than ringing forever', () => {
    const impulse = buildReverbImpulse({ sampleRate: 48000, seconds: 2.6 });
    const early = impulseTailEnergy(impulse, 0.2);
    const late = impulseTailEnergy(impulse, 2);
    expect(late).toBeLessThan(early);
  });

  it('is deterministic so the tail is reproducible', () => {
    const a = buildReverbImpulse({ seed: 42 });
    const b = buildReverbImpulse({ seed: 42 });
    expect(Array.from(a.left.slice(0, 64))).toEqual(Array.from(b.left.slice(0, 64)));
  });

  it('includes sparse early reflections in both channels', () => {
    const impulse = buildReverbImpulse();
    const earlyLeft = Array.from(impulse.left.slice(0, 2048)).some((value) => Math.abs(value) > 0.2);
    const earlyRight = Array.from(impulse.right.slice(0, 2048)).some((value) => Math.abs(value) > 0.2);
    expect(earlyLeft).toBe(true);
    expect(earlyRight).toBe(true);
  });
});
