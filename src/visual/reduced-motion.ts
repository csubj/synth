/**
 * Reduced-motion controller.
 *
 * Suppresses pulsing and rapid animation while preserving pitch position and
 * chord-quality information (both are static properties of the stage). Activates
 * automatically when the operating system requests reduced motion, and can also
 * be toggled from the instrument.
 */

export interface MediaQueryLike {
  readonly matches: boolean;
  addEventListener?: (type: 'change', listener: (event: { matches: boolean }) => void) => void;
  removeEventListener?: (type: 'change', listener: (event: { matches: boolean }) => void) => void;
}

type Listener = (enabled: boolean) => void;

export class ReducedMotionController {
  private query: MediaQueryLike | null;
  private manualOverride = false;
  private readonly listeners = new Set<Listener>();
  private readonly onChange = (event: { matches: boolean }): void => {
    this.emit();
    void event;
  };

  constructor(query?: MediaQueryLike | null) {
    if (query !== undefined) {
      this.query = query;
    } else {
      const matchMedia = (globalThis as { matchMedia?: (query: string) => MediaQueryLike }).matchMedia;
      this.query = matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    }
    this.query?.addEventListener?.('change', this.onChange);
  }

  get osRequestsReducedMotion(): boolean {
    return this.query?.matches ?? false;
  }

  get enabled(): boolean {
    return this.manualOverride || this.osRequestsReducedMotion;
  }

  /** Toggle the manual override. OS requests always win. */
  setEnabled(value: boolean): void {
    this.manualOverride = value;
    this.emit();
  }

  toggle(): void {
    this.setEnabled(!this.enabled);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const enabled = this.enabled;
    for (const listener of this.listeners) listener(enabled);
  }

  dispose(): void {
    this.query?.removeEventListener?.('change', this.onChange);
    this.listeners.clear();
  }
}
