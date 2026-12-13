import { TestBed } from '@angular/core/testing';
import { MetricsRow } from '../metrics/metrics-aggregator';
import { DEFAULT_SETTINGS, ProducerMessage, ProducerSettings } from './producer-protocol';
import { PRODUCER_WORKER_FACTORY, ProducerService } from './producer-service';
import { FakeWorker } from './testing/fake-producer-worker';

const NEW_SETTINGS: ProducerSettings = {
  instrumentCount: 2,
  updatesPerBatch: 10,
  batchIntervalMs: 50,
};

function row(symbol: string, volume: number): MetricsRow {
  return {
    symbol,
    lastPriceCents: volume > 0 ? 10200 : null,
    spreadCents: volume > 0 ? 4 : null,
    volume,
    vwapCents: volume > 0 ? 10150 : null,
    imbalance: volume > 0 ? 0.2 : null,
    bidCents: volume > 0 ? 10198 : null,
    askCents: volume > 0 ? 10202 : null,
    bidQty: volume > 0 ? 60 : 0,
    askQty: volume > 0 ? 40 : 0,
    lastTradeQty: volume > 0 ? 10 : null,
  };
}

function snapshot(runId: number, rows: MetricsRow[]): ProducerMessage {
  return { type: 'snapshot', runId, rows, droppedBatches: 0, lastBatchError: null };
}

function setup() {
  const workers: FakeWorker[] = [];
  TestBed.configureTestingModule({
    providers: [
      {
        provide: PRODUCER_WORKER_FACTORY,
        useValue: () => {
          const worker = new FakeWorker();
          workers.push(worker);
          return worker;
        },
      },
    ],
  });
  const service = TestBed.inject(ProducerService);
  return { service, workers, worker: workers[0] };
}

describe('ProducerService', () => {
  it('[RUN-29] creates one Worker and sends apply with the default settings as run 1', () => {
    const t = setup();

    expect(t.workers.length).toBe(1);
    expect(t.worker.posted).toEqual([{ type: 'apply', runId: 1, settings: DEFAULT_SETTINGS }]);
    expect(t.service.settings()).toEqual(DEFAULT_SETTINGS);
  });

  it('[RUN-30] reports starting with no rows before the Worker answers', () => {
    const t = setup();

    expect(t.service.status()).toEqual({ state: 'starting' });
    expect(t.service.rows()).toEqual([]);
    expect(t.service.droppedBatches()).toBe(0);
    expect(t.service.lastBatchError()).toBeNull();
  });

  it('[RUN-31] exposes the rows and the status the Worker reports for the current run', () => {
    const t = setup();
    const rows = [row('ALFA', 40), row('BETA', 0)];

    t.worker.emit({ type: 'status', runId: 1, state: 'running' });
    t.worker.emit(snapshot(1, rows));

    expect(t.service.status()).toEqual({ state: 'running' });
    expect(t.service.rows()).toEqual(rows);
  });

  it('[RUN-32] drops snapshots, statuses and errors that carry a previous runId', () => {
    const t = setup();
    t.service.apply(NEW_SETTINGS);
    t.worker.emit({ type: 'status', runId: 2, state: 'running' });
    t.worker.emit(snapshot(2, [row('ALFA', 0)]));

    t.worker.emit(snapshot(1, [row('ALFA', 999), row('BETA', 999)]));
    t.worker.emit({ type: 'status', runId: 1, state: 'paused' });
    t.worker.emit({ type: 'error', runId: 1, phase: 'run', message: 'old run failed' });

    expect(t.service.rows()).toEqual([row('ALFA', 0)]);
    expect(t.service.status()).toEqual({ state: 'running' });
  });

  it('[RUN-33] applies new settings as the next run and clears the previous run’s values', () => {
    const t = setup();
    t.worker.emit({ type: 'status', runId: 1, state: 'running' });
    t.worker.emit({
      type: 'snapshot',
      runId: 1,
      rows: [row('ALFA', 40)],
      droppedBatches: 2,
      lastBatchError: 'bad batch',
    });

    t.service.apply(NEW_SETTINGS);

    expect(t.worker.posted.at(-1)).toEqual({ type: 'apply', runId: 2, settings: NEW_SETTINGS });
    expect(t.service.settings()).toEqual(NEW_SETTINGS);
    expect(t.service.rows()).toEqual([]);
    expect(t.service.status()).toEqual({ state: 'starting' });
    expect(t.service.droppedBatches()).toBe(0);
    expect(t.service.lastBatchError()).toBeNull();
    expect(t.workers.length).toBe(1);
  });

  it('[RUN-34] sends pause and resume for the current run and changes status only when the Worker confirms', () => {
    const t = setup();
    t.service.apply(NEW_SETTINGS);
    t.worker.emit({ type: 'status', runId: 2, state: 'running' });

    t.service.pause();
    expect(t.worker.posted.at(-1)).toEqual({ type: 'pause', runId: 2 });
    expect(t.service.status()).toEqual({ state: 'running' });
    t.worker.emit({ type: 'status', runId: 2, state: 'paused' });
    expect(t.service.status()).toEqual({ state: 'paused' });

    t.service.resume();
    expect(t.worker.posted.at(-1)).toEqual({ type: 'resume', runId: 2 });
    expect(t.service.status()).toEqual({ state: 'paused' });
    t.worker.emit({ type: 'status', runId: 2, state: 'running' });
    expect(t.service.status()).toEqual({ state: 'running' });
  });

  it('[RUN-35] shows an error the Worker reports for the current run with its phase and text', () => {
    const t = setup();

    t.worker.emit({
      type: 'error',
      runId: 1,
      phase: 'init',
      message: 'Failed to load the market data generator: 404 Not Found',
    });

    expect(t.service.status()).toEqual({
      state: 'error',
      phase: 'init',
      message: 'Failed to load the market data generator: 404 Not Found',
    });
  });

  it('[RUN-46] keeps the fatal phase when the Worker answers a new Apply after a crash', () => {
    const t = setup();
    const message = 'The generator crashed and cannot continue: unreachable';
    t.worker.emit({ type: 'error', runId: 1, phase: 'fatal', message });

    t.service.apply(DEFAULT_SETTINGS);
    expect(t.worker.posted.at(-1)).toMatchObject({ type: 'apply', runId: 2 });
    t.worker.emit({ type: 'error', runId: 2, phase: 'fatal', message });

    expect(t.service.status()).toEqual({ state: 'error', phase: 'fatal', message });
  });

  it('[RUN-36] keeps the final snapshot of a run that stopped with an error', () => {
    const t = setup();
    const rows = [row('ALFA', 40)];

    t.worker.emit(snapshot(1, rows));
    t.worker.emit({ type: 'error', runId: 1, phase: 'run', message: 'Generation stopped' });

    expect(t.service.status()).toEqual({
      state: 'error',
      phase: 'run',
      message: 'Generation stopped',
    });
    expect(t.service.rows()).toEqual(rows);
  });

  it('[RUN-37] shows an init error when the Worker itself fails to start', () => {
    const t = setup();

    t.worker.fail();

    expect(t.service.status()).toEqual({
      state: 'error',
      phase: 'init',
      message: 'The producer Worker failed to start or crashed.',
    });
  });

  it('[RUN-38] includes the Worker error text when the error event has one', () => {
    const t = setup();

    t.worker.fail('Uncaught SyntaxError: Unexpected token');

    expect(t.service.status()).toEqual({
      state: 'error',
      phase: 'init',
      message:
        'The producer Worker failed to start or crashed: Uncaught SyntaxError: Unexpected token',
    });
  });

  it('[RUN-39] exposes the dropped-batch count and the last batch error of the current run', () => {
    const t = setup();

    t.worker.emit({
      type: 'snapshot',
      runId: 1,
      rows: [row('ALFA', 40)],
      droppedBatches: 3,
      lastBatchError: 'batch size must be between 1 and 1000, got 0',
    });

    expect(t.service.droppedBatches()).toBe(3);
    expect(t.service.lastBatchError()).toBe('batch size must be between 1 and 1000, got 0');
  });

  it('[RUN-41] keeps the Worker failure visible and sends nothing when Apply follows it', () => {
    const t = setup();
    t.worker.fail();
    const failed = t.service.status();

    t.service.apply(NEW_SETTINGS);
    t.service.pause();
    t.service.resume();

    expect(t.service.status()).toEqual(failed);
    expect(t.worker.posted).toEqual([{ type: 'apply', runId: 1, settings: DEFAULT_SETTINGS }]);
  });

  it('[RUN-42] sends the next run’s apply from a paused run and ignores the old run’s late paused status', () => {
    const t = setup();
    t.worker.emit({ type: 'status', runId: 1, state: 'paused' });

    t.service.apply(NEW_SETTINGS);
    t.worker.emit({ type: 'status', runId: 1, state: 'paused' });

    expect(t.worker.posted.at(-1)).toEqual({ type: 'apply', runId: 2, settings: NEW_SETTINGS });
    expect(t.service.status()).toEqual({ state: 'starting' });
    t.worker.emit({ type: 'status', runId: 2, state: 'running' });
    expect(t.service.status()).toEqual({ state: 'running' });
  });

  it('[RUN-43] terminates a Worker that fired its error event', () => {
    const t = setup();

    t.worker.fail('Uncaught RangeError: offset is out of bounds');

    expect(t.worker.terminated).toBe(true);
  });

  it('[RUN-44] drops a previous run’s snapshot that arrives after Apply but before the new run answers', () => {
    const t = setup();
    t.worker.emit(snapshot(1, [row('ALFA', 40)]));

    t.service.apply(NEW_SETTINGS);
    t.worker.emit(snapshot(1, [row('ALFA', 80)]));

    expect(t.service.rows()).toEqual([]);
  });

  it('[RUN-45] keeps the applied settings apart from the object passed to apply', () => {
    const t = setup();
    const draft: ProducerSettings = { ...NEW_SETTINGS };

    t.service.apply(draft);
    draft.instrumentCount = 50;

    expect(t.service.settings()).toEqual(NEW_SETTINGS);
  });

  it('[RUN-40] terminates the Worker when the application is destroyed', () => {
    const t = setup();
    expect(t.worker.terminated).toBe(false);

    TestBed.resetTestingModule();

    expect(t.worker.terminated).toBe(true);
  });
});
