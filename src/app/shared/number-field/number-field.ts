import { Component, computed, input } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';

let nextId = 0;

/**
 * Form field from the design system: label, native number input (`.input`)
 * and one message line. The message is the hint, or the field's first
 * validation error once the user has left an invalid field or tried to submit
 * (Apply marks every field touched). The error text comes from the validator,
 * so the schema is its only source.
 */
@Component({
  selector: 'app-number-field',
  imports: [FormField],
  template: `
    <label class="number-field__label" [for]="inputId">{{ label() }}</label>
    <input
      class="input"
      type="number"
      step="1"
      [id]="inputId"
      [formField]="field()"
      [attr.aria-describedby]="messageId"
      [attr.aria-invalid]="showError() ? 'true' : null"
    />
    <span
      class="number-field__message"
      [id]="messageId"
      [class.number-field__message--error]="showError()"
      >{{ showError() ? error() : hint() }}</span
    >
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
    }
    .number-field__label {
      font-size: var(--font-size-12);
    }
    .input {
      width: var(--size-input-width);
    }
    .number-field__message {
      font-size: var(--font-size-11);
      color: var(--color-text-secondary);
    }
    .number-field__message--error {
      color: var(--color-negative);
    }
  `,
})
export class NumberField {
  /** Label text. */
  readonly label = input.required<string>();
  /** Shown under a valid field, e.g. "Integer, 1–50". */
  readonly hint = input.required<string>();
  /** The Signal Forms field the input binds to. */
  readonly field = input.required<FieldTree<number | null>>();

  protected readonly inputId = `number-field-${nextId++}`;
  protected readonly messageId = `${this.inputId}-message`;
  protected readonly showError = computed(() => {
    const state = this.field()();
    return state.touched() && state.invalid();
  });
  /** The first validation error's message, shown in place of the hint. */
  protected readonly error = computed(() => this.field()().errors()[0]?.message ?? '');
}
