import { TestBed } from '@angular/core/testing';
import { MetricsRow } from '../core/metrics/metrics-aggregator';
import { ProducerMessage } from '../core/producer/producer-protocol';
import { PRODUCER_WORKER_FACTORY } from '../core/producer/producer-service';
import { FakeWorker } from '../core/producer/testing/fake-producer-worker';
import { DashboardPage } from './dashboard-page';

/** The worked example of task-description.md §1 after both trades. */
const WORKED: MetricsRow = {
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
const EMPTY: MetricsRow = {
  symbol: 'BETA',
  lastPriceCents: null,
  spreadCents: null,
  volume: 0,
  vwapCents: null,
  imbalance: null,
  bidCents: null,
  askCents: null,
  bidQty: 0,
  askQty: 0,
  lastTradeQty: null,
};

async function render() {
  const worker = new FakeWorker();
  TestBed.configureTestingModule({
    providers: [{ provide: PRODUCER_WORKER_FACTORY, useValue: () => worker }],
  });
  const fixture = TestBed.createComponent(DashboardPage);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const emit = async (message: ProducerMessage) => {
    worker.emit(message);
    await fixture.whenStable();
  };
  const snapshot = (rows: MetricsRow[], droppedBatches = 0, lastBatchError: string | null = null) =>
    emit({ type: 'snapshot', runId: 1, rows, droppedBatches, lastBatchError });
  const button = () => root.querySelector<HTMLButtonElement>('button[appButton]');
  const alert = () => root.querySelector('[role="alert"]')?.textContent?.trim() ?? null;
  const warning = () =>
    root.querySelector('[role="status"] .panel__alert')?.textContent?.trim() ?? null;
  return { worker, root, emit, snapshot, button, alert, warning };
}

function cells(row: Element): string[] {
  return Array.from(row.querySelectorAll('th, td')).map((c) => c.textContent?.trim() ?? '');
}

describe('DashboardPage', () => {
  it('[UI-16] shows the worked example formatted in a table with one row per instrument', async () => {
    const { root, emit, snapshot } = await render();
    await emit({ type: 'status', runId: 1, state: 'running' });
    await snapshot([WORKED, { ...WORKED, symbol: 'BETA', volume: 10206 }]);

    const table = root.querySelector('table.table');
    expect(cells(table!.querySelector('thead tr')!)).toEqual([
      'Instrument',
      'Last price',
      'Spread',
      'Volume',
      'VWAP',
      'Imbalance',
    ]);
    const rows = Array.from(table!.querySelectorAll('tbody tr'));
    expect(rows.map(cells)).toEqual([
      ['ALFA', '$102.00', '$0.04', '40', '$101.50', '+0.20'],
      ['BETA', '$102.00', '$0.04', '10,206', '$101.50', '+0.20'],
    ]);
    expect(rows[0].querySelector('th')?.getAttribute('scope')).toBe('row');
  });

  it('[UI-17] shows unavailable values and zero volume for an instrument before its first trade', async () => {
    const { root, snapshot } = await render();
    await snapshot([EMPTY]);

    const row = root.querySelector('tbody tr')!;
    expect(cells(row)).toEqual(['BETA', '—', '—', '0', '—', '—']);
    expect(row.querySelectorAll('.value-unavailable').length).toBe(4);
  });

  it('[UI-18] colors imbalance by its sign', async () => {
    const { root, snapshot } = await render();
    await snapshot([
      WORKED,
      { ...WORKED, symbol: 'BETA', imbalance: -0.63 },
      { ...WORKED, symbol: 'GAMA', imbalance: 0 },
    ]);

    const imbalance = Array.from(root.querySelectorAll('tbody tr td:last-child'));
    expect(imbalance.map((c) => c.className)).toEqual([
      'table__num value-positive',
      'table__num value-negative',
      'table__num value-zero',
    ]);
  });

  it('[UI-19] offers Pause while running and Resume while paused, sending the command for the current run', async () => {
    const { worker, emit, button } = await render();

    await emit({ type: 'status', runId: 1, state: 'running' });
    expect(button()?.textContent?.trim()).toBe('Pause');
    expect(button()?.classList).toContain('button--secondary');
    button()!.click();
    expect(worker.posted.at(-1)).toEqual({ type: 'pause', runId: 1 });

    await emit({ type: 'status', runId: 1, state: 'paused' });
    expect(button()?.textContent?.trim()).toBe('Resume');
    expect(button()?.classList).toContain('button--primary');
    button()!.click();
    expect(worker.posted.at(-1)).toEqual({ type: 'resume', runId: 1 });
  });

  it('[UI-20] disables Pause while the run is starting and after an error', async () => {
    const { emit, button } = await render();

    expect(button()?.disabled).toBe(true);
    await emit({ type: 'status', runId: 1, state: 'running' });
    expect(button()?.disabled).toBe(false);
    await emit({ type: 'error', runId: 1, phase: 'run', message: 'Wasm trap' });
    expect(button()?.disabled).toBe(true);
  });

  it('[UI-21] shows an init error with a hint to reload and a run error with a hint to apply settings', async () => {
    const first = await render();
    expect(first.alert()).toBeNull();
    await first.emit({ type: 'error', runId: 1, phase: 'init', message: 'Wasm failed to load' });
    expect(first.alert()).toBe('Wasm failed to load. Reload the page to try again.');

    TestBed.resetTestingModule();
    const second = await render();
    await second.emit({ type: 'error', runId: 1, phase: 'run', message: 'Wasm trap.' });
    expect(second.alert()).toBe('Wasm trap. Apply settings to start a new run.');
  });

  it('[UI-35] tells the user to reload after the generator crashed, because Apply cannot recover', async () => {
    const { emit, alert, warning } = await render();
    await emit({ type: 'status', runId: 1, state: 'running' });

    const message = 'The generator crashed and cannot continue: unreachable';
    await emit({ type: 'error', runId: 1, phase: 'fatal', message });
    expect(alert()).toBe(`${message}. Reload the page to start a new run.`);
    expect(warning()).toBeNull();
  });

  it('[UI-22] warns about skipped batches with the last batch error while the run continues', async () => {
    const { emit, snapshot, alert, warning, button } = await render();
    await emit({ type: 'status', runId: 1, state: 'running' });

    await snapshot([WORKED], 1, 'Generator overflow');
    expect(warning()).toBe('1 batch failed and was skipped. Last error: Generator overflow');
    await snapshot([WORKED], 3, 'Generator overflow');
    expect(warning()).toBe('3 batches failed and were skipped. Last error: Generator overflow');
    expect(alert()).toBeNull();
    expect(button()?.disabled).toBe(false);
  });

  it('[UI-24] shows a full-width placeholder row until the first snapshot, and no data after an init error', async () => {
    const { root, snapshot } = await render();
    const placeholder = () => root.querySelector('tbody td[colspan="6"]');

    expect(root.querySelectorAll('tbody tr').length).toBe(1);
    expect(placeholder()?.textContent?.trim()).toBe('Waiting for data…');

    await snapshot([EMPTY]);
    expect(placeholder()).toBeNull();

    TestBed.resetTestingModule();
    const failed = await render();
    await failed.emit({ type: 'error', runId: 1, phase: 'init', message: 'Wasm failed to load' });
    expect(failed.root.querySelector('tbody td[colspan="6"]')?.textContent?.trim()).toBe(
      'No data.',
    );
  });

  it('[UI-25] leaves out the last error when a snapshot reports skipped batches without one', async () => {
    const { snapshot, warning } = await render();

    await snapshot([WORKED], 2, null);
    expect(warning()).toBe('2 batches failed and were skipped.');
  });

  it('[UI-34] names the market table with a visually hidden caption', async () => {
    const { root } = await render();

    const caption = root.querySelector('table.table > caption');
    expect(caption?.textContent?.trim()).toBe('Market data');
    expect(caption?.classList.contains('visually-hidden')).toBe(true);
  });

  it('[UI-23] keeps a level-one page heading for the dashboard', async () => {
    const { root } = await render();

    expect(root.querySelector('h1')?.textContent?.trim()).toBe('Dashboard');
  });
});
