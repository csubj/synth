/**
 * Key-binding overlay.
 *
 * The complete binding must be discoverable from the running instrument, so the
 * overlay is generated from the same binding table the controller uses — it can
 * never drift from what the keys actually do.
 */

import { bindingGroups, KEY_BINDINGS, type KeyBinding } from '../input/mapping';

export interface BindingRow {
  readonly keys: string;
  readonly action: string;
}

export interface BindingGroupModel {
  readonly title: string;
  readonly rows: readonly BindingRow[];
}

export function bindingOverlayModel(): BindingGroupModel[] {
  const groups = bindingGroups();
  const toRow = (binding: KeyBinding): BindingRow => ({
    keys: binding.cap,
    action: `${binding.description}${binding.role === 'pitch' ? '' : ' — modifier'}`,
  });
  return [
    { title: 'Natural notes', rows: groups.naturals.map(toRow) },
    { title: 'Remaining pitch classes', rows: groups.accidentals.map(toRow) },
    { title: 'Expression and navigation', rows: groups.modifiers.map(toRow) },
  ];
}

export function allBindingRows(): BindingRow[] {
  return bindingOverlayModel().flatMap((group) => group.rows);
}

/** Every binding in the table must appear in the overlay exactly once. */
export function overlayCoversAllBindings(): boolean {
  return allBindingRows().length === KEY_BINDINGS.length;
}

export interface OverlayView {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  replaceChildren?(...nodes: unknown[]): void;
  innerHTML?: string;
  textContent?: string | null;
}

export class KeyBindingOverlay {
  private open = false;

  constructor(private readonly view: OverlayView | null) {
    this.render();
    this.applyVisibility();
  }

  get isOpen(): boolean {
    return this.open;
  }

  toggle(): boolean {
    this.open = !this.open;
    this.applyVisibility();
    return this.open;
  }

  close(): void {
    this.open = false;
    this.applyVisibility();
  }

  private render(): void {
    if (!this.view) return;
    const model = bindingOverlayModel();
    const html = model
      .map(
        (group) =>
          `<section><h3>${group.title}</h3><dl>${group.rows
            .map((row) => `<dt><kbd>${row.keys}</kbd></dt><dd>${row.action}</dd>`)
            .join('')}</dl></section>`,
      )
      .join('');
    if (typeof this.view.innerHTML === 'string') this.view.innerHTML = html;
  }

  private applyVisibility(): void {
    if (!this.view) return;
    if (this.open) {
      this.view.removeAttribute('hidden');
      this.view.setAttribute('data-state', 'open');
    } else {
      this.view.setAttribute('hidden', '');
      this.view.setAttribute('data-state', 'closed');
    }
  }
}
