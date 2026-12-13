import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ProducerStatus as Status } from '../../core/producer/producer-service';
import { ProducerStatus } from './producer-status';

@Component({
  imports: [ProducerStatus],
  template: `<app-producer-status [status]="status()" />`,
})
class Host {
  readonly status = signal<Status>({ state: 'starting' });
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const set = async (status: Status) => {
    fixture.componentInstance.status.set(status);
    await fixture.whenStable();
  };
  return { root, set };
}

const ERROR: Status = { state: 'error', phase: 'init', message: 'Wasm failed' };

describe('ProducerStatus', () => {
  it('[UI-11] names the producer state: Starting…, Running, Paused, Error', async () => {
    const { root, set } = await render();
    const text = () => root.querySelector('[aria-live]')?.textContent?.replace(/\s+/g, ' ').trim();

    expect(text()).toBe('Producer Starting…');
    await set({ state: 'running' });
    expect(text()).toBe('Producer Running');
    await set({ state: 'paused' });
    expect(text()).toBe('Producer Paused');
    await set(ERROR);
    expect(text()).toBe('Producer Error');
  });

  it('[UI-12] announces state changes through a polite live region', async () => {
    const { root } = await render();

    const region = root.querySelector('[aria-live]');
    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(region?.textContent).toContain('Starting…');
  });

  it('[UI-13] shows a spinner while starting and a dot of the state otherwise, hidden from screen readers', async () => {
    const { root, set } = await render();
    const indicator = () => root.querySelector('.status__indicator');

    expect(indicator()?.classList).toContain('status__indicator--spinner');
    expect(indicator()?.getAttribute('aria-hidden')).toBe('true');
    for (const state of ['running', 'paused'] as const) {
      await set({ state });
      expect(indicator()?.classList).toContain(`status__indicator--${state}`);
    }
    await set(ERROR);
    expect(indicator()?.classList).toContain('status__indicator--error');
    expect(indicator()?.classList).not.toContain('status__indicator--spinner');
  });
});
