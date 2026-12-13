import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ProducerMessage, ProducerSettings } from '../core/producer/producer-protocol';
import { PRODUCER_WORKER_FACTORY, ProducerService } from '../core/producer/producer-service';
import { FakeWorker } from '../core/producer/testing/fake-producer-worker';
import { SettingsPage } from './settings-page';

const LABELS = ['Instrument count', 'Updates per batch', 'Batch interval, ms'];

async function render(before?: (producer: ProducerService) => void) {
  const worker = new FakeWorker();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: PRODUCER_WORKER_FACTORY, useValue: () => worker }],
  });
  const producer = TestBed.inject(ProducerService);
  before?.(producer);
  const fixture = TestBed.createComponent(SettingsPage);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const inputs = () => Array.from(root.querySelectorAll<HTMLInputElement>('input'));
  const messages = () =>
    Array.from(root.querySelectorAll('.number-field__message')).map(
      (m) => m.textContent?.trim() ?? '',
    );
  const type = async (index: number, text: string) => {
    const input = inputs()[index];
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const apply = async () => {
    root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();
  };
  const emit = async (message: ProducerMessage) => {
    worker.emit(message);
    await fixture.whenStable();
  };
  const applied = () => worker.posted.filter((c) => c.type === 'apply');
  const note = () => root.querySelector('.settings__note')?.textContent?.trim() ?? null;
  return { worker, producer, fixture, root, inputs, messages, type, apply, emit, applied, note };
}

describe('SettingsPage', () => {
  it('[SET-07] opens with the settings of the current run', async () => {
    const custom: ProducerSettings = {
      instrumentCount: 12,
      updatesPerBatch: 300,
      batchIntervalMs: 250,
    };
    const { root, inputs } = await render((producer) => producer.apply(custom));

    const labels = Array.from(root.querySelectorAll('label')).map((l) => l.textContent?.trim());
    expect(labels).toEqual(LABELS);
    expect(inputs().map((i) => i.value)).toEqual(['12', '300', '250']);
  });

  it('[SET-08] does not touch the producer while the form is edited', async () => {
    const { worker, producer, type } = await render();
    const postedBefore = worker.posted.length;

    await type(0, '20');
    await type(2, '1000');

    expect(worker.posted.length).toBe(postedBefore);
    expect(producer.settings()).toEqual({
      instrumentCount: 5,
      updatesPerBatch: 100,
      batchIntervalMs: 500,
    });
  });

  it('[SET-09] starts a new run with the draft settings on Apply', async () => {
    const { producer, type, apply, applied } = await render();

    await type(0, '20');
    await type(1, '250');
    await type(2, '1000');
    await apply();

    const settings = { instrumentCount: 20, updatesPerBatch: 250, batchIntervalMs: 1000 };
    expect(applied().at(-1)).toEqual({ type: 'apply', runId: 2, settings });
    expect(producer.settings()).toEqual(settings);
  });

  it('[SET-10] clears the previous run’s values on Apply and ignores its late snapshot', async () => {
    const { producer, emit, apply } = await render();
    const row = {
      symbol: 'ALFA',
      lastPriceCents: 10200,
      spreadCents: 4,
      volume: 40,
      vwapCents: 10150,
      imbalance: 0.2,
      bidCents: 10198,
      askCents: 10202,
      bidQty: 60,
      askQty: 40,
      lastTradeQty: 10,
    };
    await emit({
      type: 'snapshot',
      runId: 1,
      rows: [row],
      droppedBatches: 0,
      lastBatchError: null,
    });
    expect(producer.rows()).toEqual([row]);

    await apply();
    expect(producer.rows()).toEqual([]);

    await emit({
      type: 'snapshot',
      runId: 1,
      rows: [row],
      droppedBatches: 0,
      lastBatchError: null,
    });
    expect(producer.rows()).toEqual([]);
  });

  it('[SET-11] starts a new run from a paused one on Apply', async () => {
    const { producer, emit, apply, applied } = await render();
    await emit({ type: 'status', runId: 1, state: 'paused' });

    await apply();

    expect(applied().at(-1)?.runId).toBe(2);
    expect(producer.status()).toEqual({ state: 'starting' });
  });

  it('[SET-12] blocks Apply while the draft is invalid and shows every field error', async () => {
    const { producer, inputs, messages, type, apply, applied } = await render();

    await type(0, '0');
    await type(2, '20');
    await apply();

    expect(applied().length).toBe(1);
    expect(producer.settings().instrumentCount).toBe(5);
    expect(messages()).toEqual([
      'Must be an integer from 1 to 50',
      'Integer, 1–1,000',
      'Must be an integer from 50 to 2,000',
    ]);
    expect(inputs().map((i) => i.getAttribute('aria-invalid'))).toEqual(['true', null, 'true']);
  });

  it('[SET-13] blocks Apply for an empty or fractional field', async () => {
    const { type, apply, applied } = await render();

    await type(1, '');
    await apply();
    await type(1, '100');
    await type(0, '2.5');
    await apply();

    expect(applied().length).toBe(1);
  });

  it('[UI-53] moves focus to the first invalid field when Apply is blocked', async () => {
    const { inputs, type, apply } = await render();

    await type(2, '20');
    await type(0, '0');
    await apply();
    expect(document.activeElement).toBe(inputs()[0]);

    await type(0, '5');
    await apply();
    expect(document.activeElement).toBe(inputs()[2]);
  });

  it('[UI-42] keeps Apply enabled as the primary submit button, with a note on what it does', async () => {
    const { root, type, note } = await render();
    await type(0, '0');

    const button = root.querySelector<HTMLButtonElement>('form button[type="submit"]');
    expect(button?.textContent?.trim()).toBe('Apply');
    expect(button?.classList).toContain('button--primary');
    expect(button?.disabled).toBe(false);
    expect(note()).toBe('Apply starts a new run and clears current values.');
  });

  it('[UI-43] confirms a successful Apply in a polite live region until the next edit', async () => {
    const { root, type, apply, note } = await render();

    await apply();
    expect(note()).toBe('Applied. A new run has started. Go to the dashboard');
    expect(root.querySelector('.settings__note')?.getAttribute('aria-live')).toBe('polite');
    const link = root.querySelector<HTMLAnchorElement>('.settings__note a');
    expect(link?.textContent?.trim()).toBe('Go to the dashboard');
    expect(link?.getAttribute('href')).toBe('/');

    await type(0, '7');
    expect(note()).toBe('Apply starts a new run and clears current values.');
  });

  it('[UI-44] has a level-one page heading and a panel titled Producer settings', async () => {
    const { root } = await render();

    expect(root.querySelector('h1')?.textContent?.trim()).toBe('Settings');
    expect(root.querySelector('.panel__heading')?.textContent?.trim()).toBe('Producer settings');
  });

  it('[UI-45] shows a failed producer with a hint to reload, since Apply cannot help', async () => {
    const { worker, fixture, root } = await render();

    worker.fail('Script error');
    await fixture.whenStable();

    expect(root.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'The producer Worker failed to start or crashed: Script error. Reload the page to try again.',
    );
  });

  it('[UI-46] shows a crashed generator with a hint to reload, since Apply cannot help', async () => {
    const { emit, root } = await render();

    await emit({ type: 'error', runId: 1, phase: 'fatal', message: 'Wasm trap' });

    expect(root.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Wasm trap. Reload the page to start a new run.',
    );
  });

  it('[UI-47] does not show a run error, since Apply starts a new run', async () => {
    const { emit, root } = await render();

    await emit({ type: 'error', runId: 1, phase: 'run', message: 'Rejected settings' });

    expect(root.querySelector('[role="alert"]')).toBeNull();
  });

  it('[UI-48] does not confirm Apply after the Worker has failed', async () => {
    const { worker, fixture, apply, note } = await render();
    worker.fail('Script error');
    await fixture.whenStable();

    await apply();

    expect(note()).toBe('Apply is unavailable until the page is reloaded.');
  });

  it('[UI-49] ignores a stale-run error after a crash blocked Apply', async () => {
    const { emit, apply, applied, note } = await render();
    await emit({ type: 'error', runId: 1, phase: 'fatal', message: 'Wasm trap' });

    await apply();
    await emit({ type: 'error', runId: 2, phase: 'fatal', message: 'Wasm trap' });

    expect(applied().length).toBe(1);
    expect(note()).toBe('Apply is unavailable until the page is reloaded.');
  });

  it('[UI-54] sends no Apply after a crash, keeping the reload alert and never confirming', async () => {
    const { emit, apply, applied, note, root } = await render();
    await emit({ type: 'error', runId: 1, phase: 'fatal', message: 'Wasm trap' });

    await apply();

    expect(applied().length).toBe(1);
    expect(note()).toBe('Apply is unavailable until the page is reloaded.');
    expect(root.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Wasm trap. Reload the page to start a new run.',
    );
  });

  it('[UI-55] sends no Apply after an init error, keeping the reload alert', async () => {
    const { emit, apply, applied, root } = await render();
    await emit({ type: 'error', runId: 1, phase: 'init', message: 'Failed to load the generator' });

    await apply();

    expect(applied().length).toBe(1);
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('[UI-56] drops the confirmation when a healthy run’s Apply is answered with a fatal error', async () => {
    const { emit, apply, note } = await render();
    await emit({ type: 'status', runId: 1, state: 'running' });

    await apply();
    expect(note()).toContain('Applied.');
    await emit({ type: 'error', runId: 2, phase: 'fatal', message: 'Wasm trap' });

    expect(note()).toBe('Apply is unavailable until the page is reloaded.');
  });

  it('[UI-57] still sends Apply after a run error, since a new run is the fix', async () => {
    const { emit, apply, applied } = await render();
    await emit({ type: 'error', runId: 1, phase: 'run', message: 'Rejected settings' });

    await apply();

    expect(applied().length).toBe(2);
  });

  it('[UI-52] drops the confirmation when the new run fails with a run error', async () => {
    const { emit, apply, note } = await render();

    await apply();
    await emit({ type: 'error', runId: 2, phase: 'run', message: 'Rejected settings' });

    expect(note()).toBe('Apply starts a new run and clears current values.');
  });
});
