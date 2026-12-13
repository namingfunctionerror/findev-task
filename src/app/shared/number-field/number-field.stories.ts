import { Component, computed, effect, input, linkedSignal } from '@angular/core';
import { form, validate } from '@angular/forms/signals';
import preview from '../../../../.storybook/preview';
import { rangeError, rangeHint } from '../../settings/settings-form';
import { NumberField } from './number-field';

/** Storybook only: owns a one-field Signal Form with an integer range rule. */
@Component({
  selector: 'app-number-field-demo',
  imports: [NumberField],
  template: `<app-number-field [label]="label()" [hint]="hint()" [field]="demo.value" />`,
})
class NumberFieldDemo {
  readonly label = input('Instruments');
  readonly min = input(1);
  readonly max = input(50);
  readonly value = input<number | null>(10);
  /** Shows the error at once, as after a blocked Apply. */
  readonly touched = input(false);

  private readonly model = linkedSignal(() => ({ value: this.value() }));
  protected readonly demo = form(this.model, (path) => {
    validate(path.value, ({ value }) => {
      const v = value();
      const range = { min: this.min(), max: this.max() };
      const ok = v !== null && Number.isInteger(v) && v >= range.min && v <= range.max;
      return ok ? undefined : { kind: 'range', message: rangeError(range) };
    });
  });
  protected readonly hint = computed(() => rangeHint({ min: this.min(), max: this.max() }));

  constructor() {
    effect(() => {
      if (this.touched()) this.demo.value().markAsTouched();
    });
  }
}

const meta = preview.meta({
  title: 'Design system/Number field',
  component: NumberFieldDemo,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Shown through a small demo host that owns a Signal Form. Type a value and leave the field to see the error.',
      },
    },
  },
  args: { label: 'Instruments', min: 1, max: 50, value: 10, touched: false },
});

export const Valid = meta.story();

export const OutOfRange = meta.story({ args: { value: 120, touched: true } });

export const Empty = meta.story({ args: { value: null, touched: true } });

export const LargeRange = meta.story({
  args: { label: 'Updates per batch', min: 1, max: 1000, value: 500 },
});
