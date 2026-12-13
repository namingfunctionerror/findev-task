import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Button, ButtonVariant } from './button';

@Component({
  imports: [Button],
  template: `
    <button
      appButton
      type="button"
      [variant]="variant()"
      [disabled]="disabled()"
      (click)="clicks = clicks + 1"
    >
      Pause
    </button>
  `,
})
class Host {
  readonly variant = signal<ButtonVariant>('primary');
  readonly disabled = signal(false);
  clicks = 0;
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const button = (fixture.nativeElement as HTMLElement).querySelector(
    'button',
  ) as HTMLButtonElement;
  return { fixture, button };
}

describe('Button', () => {
  it('[UI-09] renders the label on the native button and marks the variant with a class', async () => {
    const { fixture, button } = await render();

    expect(button.textContent?.trim()).toBe('Pause');
    expect(button.classList).toContain('button--primary');

    fixture.componentInstance.variant.set('secondary');
    await fixture.whenStable();
    expect(button.classList).toContain('button--secondary');
    expect(button.classList).not.toContain('button--primary');
  });

  it('[UI-10] keeps native disabled behavior: a disabled button fires no click', async () => {
    const { fixture, button } = await render();

    button.click();
    expect(fixture.componentInstance.clicks).toBe(1);

    fixture.componentInstance.disabled.set(true);
    await fixture.whenStable();
    button.click();
    expect(button.disabled).toBe(true);
    expect(fixture.componentInstance.clicks).toBe(1);
  });
});
