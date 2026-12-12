import { Component, input } from '@angular/core';

/** `primary`: white fill (Apply, Resume). `secondary`: surface fill with a border (Pause). */
export type ButtonVariant = 'primary' | 'secondary';

/**
 * Styles a native `<button>`; type, disabled, focus and keyboard stay native.
 * An optional icon goes inside as content, marked `aria-hidden="true"`.
 */
@Component({
  // An attribute selector on the native element keeps the real <button> (ADR 0012, design-system Button);
  // the rule only allows `app-` element selectors for components.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'button[appButton]',
  template: `<ng-content />`,
  host: { '[class]': '"button--" + variant()' },
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      height: var(--size-button-height);
      padding: 0 var(--space-12);
      border: 1px solid transparent;
      border-radius: var(--radius-control);
      font: inherit;
      font-size: var(--font-size-12);
      font-weight: var(--font-weight-medium);
      cursor: pointer;
    }
    :host(.button--primary) {
      background: var(--color-text);
      color: var(--color-bg);
    }
    :host(.button--secondary) {
      background: var(--color-surface);
      border-color: var(--color-border-control);
      color: var(--color-text);
    }
    :host(:disabled) {
      background: var(--color-surface);
      border-color: var(--color-border-subtle);
      color: var(--color-text-muted);
      cursor: not-allowed;
    }
  `,
})
export class Button {
  /** Visual variant. */
  readonly variant = input<ButtonVariant>('primary');
}
