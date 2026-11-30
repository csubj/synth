/**
 * Keyboard rollover diagnostics.
 *
 * Cheap membrane keyboards cannot report every simultaneous key. Software cannot
 * raise that ceiling, so the instrument measures what the hardware actually
 * delivers and warns when the configured voice limit exceeds it.
 */

export interface RolloverAdvice {
  readonly observedMax: number;
  readonly configuredLimit: number;
  readonly safe: boolean;
  readonly message: string;
}

export class RolloverProbe {
  private observed = 0;
  private readonly samples: number[] = [];

  /** Record the number of distinct pitch keys currently held. */
  record(activePitchKeys: number): void {
    if (!Number.isFinite(activePitchKeys)) return;
    const value = Math.max(0, Math.floor(activePitchKeys));
    if (value > this.observed) this.observed = value;
    this.samples.push(value);
  }

  get maxObserved(): number {
    return this.observed;
  }

  get sampleCount(): number {
    return this.samples.length;
  }

  advice(configuredLimit: number): RolloverAdvice {
    const observedMax = this.observed;
    if (this.samples.length === 0) {
      return {
        observedMax,
        configuredLimit,
        safe: true,
        message: 'Rollover check: not measured yet — hold several keys to measure this keyboard.',
      };
    }
    const safe = configuredLimit <= observedMax;
    return {
      observedMax,
      configuredLimit,
      safe,
      message: safe
        ? `Rollover check: ${observedMax} simultaneous keys measured; voice limit ${configuredLimit} fits.`
        : `Rollover check: ${observedMax} simultaneous keys measured; voice limit ${configuredLimit} exceeds what this keyboard delivers so far. Hold more keys to confirm, or lower the limit.`,
    };
  }

  reset(): void {
    this.observed = 0;
    this.samples.length = 0;
  }
}
