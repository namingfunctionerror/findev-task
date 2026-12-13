import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Panel } from './panel';

@Component({
  imports: [Panel],
  template: `
    <app-panel heading="Market" [error]="error()" [warning]="warning()">
      <button panelActions type="button">Pause</button>
      <p>Body content</p>
    </app-panel>
  `,
})
class Host {
  readonly error = signal<string | null>(null);
  readonly warning = signal<string | null>(null);
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('Panel', () => {
  it('[UI-14] puts the heading and the actions in the header and the rest in the body', async () => {
    const { root } = await render();

    const header = root.querySelector('.panel__header');
    expect(header?.querySelector('h2')?.textContent?.trim()).toBe('Market');
    expect(header?.querySelector('button')?.textContent?.trim()).toBe('Pause');
    expect(root.querySelector('.panel__body p')?.textContent?.trim()).toBe('Body content');
    expect(root.querySelector('section')?.getAttribute('aria-labelledby')).toBe(
      header?.querySelector('h2')?.id,
    );
  });

  it('[UI-15] shows an error line with role alert under the header only while there is an error', async () => {
    const { fixture, root } = await render();
    const alert = () => root.querySelector('[role="alert"]');

    expect(alert()).toBeNull();

    fixture.componentInstance.error.set('The producer failed to start: Wasm failed');
    await fixture.whenStable();
    expect(alert()?.textContent?.trim()).toBe('The producer failed to start: Wasm failed');
    expect(root.querySelector('.panel__header + [role="alert"]')).not.toBeNull();

    fixture.componentInstance.error.set(null);
    await fixture.whenStable();
    expect(alert()).toBeNull();
  });

  it('[UI-36] shows a warning line under the header in a polite status region, not as an alert', async () => {
    const { fixture, root } = await render();
    const region = () => root.querySelector('.panel__header + [role="status"]');

    expect(region()).not.toBeNull();
    expect(region()?.textContent?.trim()).toBe('');
    expect(root.querySelector('.panel__alert')).toBeNull();

    fixture.componentInstance.warning.set('2 batches failed and were skipped.');
    await fixture.whenStable();
    expect(region()?.querySelector('.panel__alert')?.textContent?.trim()).toBe(
      '2 batches failed and were skipped.',
    );
    expect(root.querySelector('[role="alert"]')).toBeNull();

    fixture.componentInstance.warning.set(null);
    await fixture.whenStable();
    expect(region()?.textContent?.trim()).toBe('');
  });
});
