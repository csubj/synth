import { describe, expect, it } from 'vitest';
import { RolloverProbe } from '../src/input/rollover';

describe('task 4.8 keyboard rollover diagnostics', () => {
  it('measures the maximum simultaneous keys the hardware delivered', () => {
    const probe = new RolloverProbe();
    probe.record(2);
    probe.record(5);
    probe.record(3);
    expect(probe.maxObserved).toBe(5);
    expect(probe.sampleCount).toBe(3);
  });

  it('flags a voice limit above what the keyboard can deliver', () => {
    const probe = new RolloverProbe();
    probe.record(4);
    const unsafe = probe.advice(8);
    expect(unsafe.safe).toBe(false);
    expect(unsafe.message).toContain('exceeds');

    const safe = probe.advice(4);
    expect(safe.safe).toBe(true);
    expect(safe.message).toContain('fits');
  });

  it('never exceeds the observed maximum by clamping the configured limit', () => {
    const probe = new RolloverProbe();
    probe.record(6);
    expect(probe.advice(6).safe).toBe(true);
    expect(probe.advice(7).safe).toBe(false);
  });
});
