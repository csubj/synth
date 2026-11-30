/**
 * Audio activation gate.
 *
 * Browsers require a user gesture before audio output, so the instrument shows a
 * visible prompt until the first interaction activates the AudioContext.
 */

export interface GateView {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  textContent: string | null;
}

export const ACTIVATION_PROMPT = 'Press any key to begin';

export class ActivationGate {
  private active = false;

  constructor(private readonly view: GateView | null) {
    if (view) view.textContent = ACTIVATION_PROMPT;
    this.applyVisibility();
  }

  get visible(): boolean {
    return !this.active;
  }

  get audioActive(): boolean {
    return this.active;
  }

  setActive(active: boolean): void {
    this.active = active;
    this.applyVisibility();
  }

  private applyVisibility(): void {
    if (!this.view) return;
    if (this.active) {
      this.view.setAttribute('hidden', '');
      this.view.setAttribute('data-state', 'active');
    } else {
      this.view.removeAttribute('hidden');
      this.view.setAttribute('data-state', 'pending');
      this.view.textContent = ACTIVATION_PROMPT;
    }
  }
}
