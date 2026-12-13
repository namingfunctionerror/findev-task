import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form, validate } from '@angular/forms/signals';
import { NumberField } from './number-field';

@Component({
  imports: [NumberField],
  template: `
    <app-number-field
      label="Batch interval, ms"
      hint="Integer, 50–2,000"
      [field]="settings.interval"
    />
  `,
})
class Host {
  readonly model = signal<{ interval: number | null }>({ interval: 500 });
  readonly settings = form(this.model, (path) => {
    validate(path.interval, ({ value }) =>
      value() !== null && (value() ?? 0) >= 50
        ? undefined
        : { kind: 'range', message: 'Must be an integer from 50 to 2,000' },
    );
  });
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el: HTMLElement = fixture.nativeElement;
  const input = el.querySelector('input') as HTMLInputElement;
  const message = () => el.querySelector('.number-field__message') as HTMLElement;
  const type = async (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const blur = async () => {
    input.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  };
  return { fixture, el, input, message, type, blur };
}

describe('NumberField', () => {
  it('[UI-37] links the label and the hint to a native number input', async () => {
    const { el, input, message } = await render();
    const label = el.querySelector('label') as HTMLLabelElement;

    expect(label.textContent?.trim()).toBe('Batch interval, ms');
    expect(label.htmlFor).toBe(input.id);
    expect(input.id).not.toBe('');
    expect(input.classList).toContain('input');
    expect(input.type).toBe('number');
    expect(input.step).toBe('1');
    expect(input.getAttribute('aria-describedby')).toBe(message().id);
    expect(message().textContent?.trim()).toBe('Integer, 50–2,000');
  });

  it('[UI-38] writes what is typed into the draft model', async () => {
    const { fixture, input, type } = await render();

    expect(input.value).toBe('500');
    await type('750');

    expect(fixture.componentInstance.model()).toEqual({ interval: 750 });
  });

  it('[UI-39] shows the validator error message in place of the hint once an invalid field is left', async () => {
    const { input, message, type, blur } = await render();

    await type('20');
    expect(message().textContent?.trim()).toBe('Integer, 50–2,000');
    expect(input.getAttribute('aria-invalid')).not.toBe('true');

    await blur();
    expect(message().textContent?.trim()).toBe('Must be an integer from 50 to 2,000');
    expect(message().classList).toContain('number-field__message--error');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('[UI-40] goes back to the hint when a touched field becomes valid', async () => {
    const { input, message, type, blur } = await render();

    await type('20');
    await blur();
    await type('60');

    expect(message().textContent?.trim()).toBe('Integer, 50–2,000');
    expect(message().classList).not.toContain('number-field__message--error');
    expect(input.getAttribute('aria-invalid')).not.toBe('true');
  });

  it('[UI-41] gives every field its own input id', async () => {
    const first = await render();
    const second = await render();

    expect(first.input.id).not.toBe(second.input.id);
    expect(first.message().id).not.toBe(second.message().id);
  });
});
