import { INSTRUMENT, PRICE_CENTS, TRADE_QTY, UPDATE_STRIDE } from '../market-update';
import { MetricsRow } from '../metrics/metrics-aggregator';
import { ProducerMessage, ProducerSettings } from './producer-protocol';
import {
  BatchGenerator,
  MAX_CONSECUTIVE_FAILED_BATCHES,
  RunController,
  SNAPSHOT_MIN_INTERVAL_MS,
} from './run-controller';

const SYMBOLS = ['ALFA', 'BETA', 'GAMA', 'DLTA', 'EPSI'];

/** What one `nextBatch` call of the fake does; calls past the script succeed. */
type Step = 'ok' | 'throw' | 'bad-index' | 'trap';

/**
 * A generator with no randomness: every update is a trade of 1 unit at $100
 * with a valid quote, spread round-robin over the instruments.
 */
class FakeGenerator implements BatchGenerator {
  readonly batchSizes: number[] = [];
  freed = false;
  /** Faults to inject, one per `nextBatch` call, in order. */
  script: Step[] = [];

  constructor(private readonly instrumentCount: number) {}

  nextBatch(size: number): Int32Array {
    this.batchSizes.push(size);
    const step = this.script[this.batchSizes.length - 1] ?? 'ok';
    if (step === 'throw') throw new Error('batch size must be between 1 and 1000, got 0');
    if (step === 'trap') throw new WebAssembly.RuntimeError('unreachable');
    const out = new Int32Array(size * UPDATE_STRIDE);
    for (let i = 0; i < size; i++) {
      const base = i * UPDATE_STRIDE;
      out[base + INSTRUMENT] = i % this.instrumentCount;
      out[base + PRICE_CENTS] = 10_000;
      out[base + TRADE_QTY] = 1;
      out.set([9_999, 10_000, 100, 100], base + 3);
    }
    if (step === 'bad-index') out[(size - 1) * UPDATE_STRIDE + INSTRUMENT] = this.instrumentCount;
    return out;
  }

  symbols(): string[] {
    return SYMBOLS.slice(0, this.instrumentCount);
  }

  free(): void {
    this.freed = true;
  }
}

const DEFAULTS: ProducerSettings = {
  instrumentCount: 5,
  updatesPerBatch: 100,
  batchIntervalMs: 500,
};

function setup(options: { rejectAfter?: number } = {}) {
  const messages: ProducerMessage[] = [];
  const generators: FakeGenerator[] = [];
  const created: { seed: number; instrumentCount: number }[] = [];
  let seed = 41;
  const controller = new RunController({
    createGenerator: (s, instrumentCount) => {
      if (options.rejectAfter !== undefined && created.length >= options.rejectAfter) {
        throw new Error('instrument count must be between 1 and 50, got 0');
      }
      created.push({ seed: s, instrumentCount });
      const g = new FakeGenerator(instrumentCount);
      generators.push(g);
      return g;
    },
    post: (m) => messages.push(m),
    nextSeed: () => ++seed,
    now: () => Date.now(),
  });
  const snapshots = () =>
    messages.filter(
      (m): m is Extract<ProducerMessage, { type: 'snapshot' }> => m.type === 'snapshot',
    );
  const lastRows = (): MetricsRow[] => snapshots().at(-1)?.rows ?? [];
  const totalVolume = () => lastRows().reduce((sum, r) => sum + r.volume, 0);
  return { controller, messages, generators, created, snapshots, lastRows, totalVolume };
}

describe('RunController', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('[RUN-01] apply posts a running status and an empty snapshot for the new run at once', () => {
    const t = setup();

    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });

    expect(t.messages).toEqual([
      { type: 'status', runId: 1, state: 'running' },
      {
        type: 'snapshot',
        runId: 1,
        rows: SYMBOLS.map((symbol) => ({
          symbol,
          lastPriceCents: null,
          spreadCents: null,
          volume: 0,
          vwapCents: null,
          imbalance: null,
        })),
        droppedBatches: 0,
        lastBatchError: null,
      },
    ]);
  });

  it('[RUN-02] generates one batch of the requested size per interval and counts every trade', () => {
    const t = setup();
    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });

    vi.advanceTimersByTime(499);
    expect(t.generators[0].batchSizes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(t.generators[0].batchSizes).toEqual([100]);
    vi.advanceTimersByTime(1_000);

    expect(t.generators[0].batchSizes).toEqual([100, 100, 100]);
    expect(t.totalVolume()).toBe(300);
  });

  it('[RUN-03] posts at most one snapshot per 100 ms at the fastest rate and still delivers the latest totals', () => {
    const t = setup();
    t.controller.handle({
      type: 'apply',
      runId: 1,
      settings: { instrumentCount: 5, updatesPerBatch: 1_000, batchIntervalMs: 50 },
    });
    const before = t.snapshots().length;

    vi.advanceTimersByTime(1_000);

    expect(SNAPSHOT_MIN_INTERVAL_MS).toBe(100);
    expect(t.generators[0].batchSizes.length).toBe(20);
    expect(t.snapshots().length - before).toBe(10);
    // Every batch shows up in a snapshot within the throttle interval.
    const generated = t.generators[0].batchSizes.length * 1_000;
    vi.advanceTimersByTime(SNAPSHOT_MIN_INTERVAL_MS);
    expect(t.totalVolume()).toBeGreaterThanOrEqual(generated);
  });

  it('[RUN-04] pause stops generation and posts the final totals', () => {
    const t = setup();
    t.controller.handle({
      type: 'apply',
      runId: 1,
      settings: { instrumentCount: 5, updatesPerBatch: 1_000, batchIntervalMs: 50 },
    });
    vi.advanceTimersByTime(150); // 3 batches; the third one's snapshot is throttled

    t.controller.handle({ type: 'pause', runId: 1 });
    const pausedAt = t.messages.length;
    vi.advanceTimersByTime(10_000);

    expect(t.generators[0].batchSizes.length).toBe(3);
    expect(t.messages.slice(pausedAt - 2)).toEqual([
      expect.objectContaining({ type: 'snapshot', runId: 1 }),
      { type: 'status', runId: 1, state: 'paused' },
    ]);
    expect(t.totalVolume()).toBe(3_000);
    expect(t.messages.length).toBe(pausedAt);
  });

  it('[RUN-05] resume keeps the totals and generates nothing for the paused interval', () => {
    const t = setup();
    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });
    vi.advanceTimersByTime(1_000); // 2 batches
    t.controller.handle({ type: 'pause', runId: 1 });
    vi.advanceTimersByTime(60_000);

    t.controller.handle({ type: 'resume', runId: 1 });
    expect(t.messages.at(-1)).toEqual({ type: 'status', runId: 1, state: 'running' });
    vi.advanceTimersByTime(500);

    expect(t.generators).toHaveLength(1);
    expect(t.generators[0].batchSizes.length).toBe(3);
    expect(t.totalVolume()).toBe(300);
  });

  it('[RUN-06] apply starts a new run from zero with the new settings and frees the previous generator', () => {
    const t = setup();
    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });
    vi.advanceTimersByTime(1_000);

    t.controller.handle({
      type: 'apply',
      runId: 2,
      settings: { instrumentCount: 2, updatesPerBatch: 10, batchIntervalMs: 50 },
    });

    expect(t.generators[0].freed).toBe(true);
    expect(t.lastRows()).toEqual([
      expect.objectContaining({ symbol: 'ALFA', volume: 0, lastPriceCents: null }),
      expect.objectContaining({ symbol: 'BETA', volume: 0, lastPriceCents: null }),
    ]);
    vi.advanceTimersByTime(100);
    expect(t.generators[0].batchSizes.length).toBe(2);
    expect(t.generators[1].batchSizes).toEqual([10, 10]);
  });

  it('[RUN-07] apply while paused starts generating the new run', () => {
    const t = setup();
    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });
    t.controller.handle({ type: 'pause', runId: 1 });

    t.controller.handle({ type: 'apply', runId: 2, settings: DEFAULTS });
    vi.advanceTimersByTime(500);

    expect(t.messages).toContainEqual({ type: 'status', runId: 2, state: 'running' });
    expect(t.generators[1].batchSizes).toEqual([100]);
  });

  it('[RUN-08] sends nothing tagged with the previous runId after apply', () => {
    const t = setup();
    t.controller.handle({
      type: 'apply',
      runId: 1,
      settings: { instrumentCount: 5, updatesPerBatch: 1_000, batchIntervalMs: 50 },
    });
    vi.advanceTimersByTime(150); // leaves a throttled snapshot of run 1 pending

    t.controller.handle({ type: 'apply', runId: 2, settings: DEFAULTS });
    const appliedAt = t.messages.length;
    vi.advanceTimersByTime(2_000);

    expect(t.messages.slice(appliedAt).length).toBeGreaterThan(0);
    expect(t.messages.slice(appliedAt).every((m) => m.runId === 2)).toBe(true);
  });

  it('[RUN-09] creates each run generator with a fresh seed and the requested instrument count', () => {
    const t = setup();

    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });
    t.controller.handle({ type: 'apply', runId: 2, settings: { ...DEFAULTS, instrumentCount: 3 } });

    expect(t.created).toEqual([
      { seed: 42, instrumentCount: 5 },
      { seed: 43, instrumentCount: 3 },
    ]);
  });

  it('[RUN-14] drops a batch the generator fails to produce, reports it and keeps generating', () => {
    const t = setup();
    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });
    t.generators[0].script = ['ok', 'throw', 'ok'];

    vi.advanceTimersByTime(1_000);
    expect(t.snapshots().at(-1)).toMatchObject({
      droppedBatches: 1,
      lastBatchError: 'batch size must be between 1 and 1000, got 0',
    });
    vi.advanceTimersByTime(500);

    expect(t.generators[0].batchSizes.length).toBe(3);
    expect(t.totalVolume()).toBe(200);
    expect(t.messages.some((m) => m.type === 'error')).toBe(false);
  });

  it('[RUN-15] drops a batch the metrics reject without changing the totals', () => {
    const t = setup();
    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });
    t.generators[0].script = ['ok', 'bad-index'];

    vi.advanceTimersByTime(1_000);

    expect(t.totalVolume()).toBe(100);
    expect(t.snapshots().at(-1)).toMatchObject({
      droppedBatches: 1,
      lastBatchError: 'Update 99 has instrument index 5; expected 0..4',
    });
  });

  it('[RUN-16] keeps the run going when a good batch interrupts a series of failures', () => {
    const t = setup();
    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });
    const nineFailures: ('throw' | 'ok')[] = Array(MAX_CONSECUTIVE_FAILED_BATCHES - 1).fill(
      'throw',
    );
    t.generators[0].script = [...nineFailures, 'ok', ...nineFailures];

    vi.advanceTimersByTime(500 * 20);

    expect(t.messages.some((m) => m.type === 'error')).toBe(false);
    expect(t.snapshots().at(-1)).toMatchObject({ droppedBatches: 18 });
    expect(t.totalVolume()).toBe(200);
  });

  it('[RUN-17] stops the run with an error after 10 failed batches in a row; apply starts a fresh run', () => {
    const t = setup();
    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });
    t.generators[0].script = ['ok', ...Array(MAX_CONSECUTIVE_FAILED_BATCHES).fill('throw')];

    vi.advanceTimersByTime(500 * (MAX_CONSECUTIVE_FAILED_BATCHES + 1));
    expect(MAX_CONSECUTIVE_FAILED_BATCHES).toBe(10);
    expect(t.messages.slice(-2)).toEqual([
      expect.objectContaining({ type: 'snapshot', runId: 1, droppedBatches: 10 }),
      {
        type: 'error',
        runId: 1,
        phase: 'run',
        message:
          'Generation stopped after 10 failed batches in a row. Last error: batch size must be between 1 and 1000, got 0',
      },
    ]);
    expect(t.totalVolume()).toBe(100);
    expect(t.generators[0].freed).toBe(true);

    const stoppedAt = t.messages.length;
    t.controller.handle({ type: 'resume', runId: 1 });
    vi.advanceTimersByTime(5_000);
    expect(t.messages.length).toBe(stoppedAt);
    expect(t.generators[0].batchSizes.length).toBe(11);

    t.controller.handle({ type: 'apply', runId: 2, settings: DEFAULTS });
    vi.advanceTimersByTime(500);
    expect(t.snapshots().at(-1)).toMatchObject({ runId: 2, droppedBatches: 0 });
    expect(t.totalVolume()).toBe(100);
  });

  it('[RUN-18] stops at once when the Wasm traps and answers every later command with that error', () => {
    const t = setup();
    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });
    t.generators[0].script = ['ok', 'trap'];

    vi.advanceTimersByTime(1_000);
    const message = 'The generator crashed and cannot continue: unreachable';
    expect(t.messages.at(-1)).toEqual({ type: 'error', runId: 1, phase: 'run', message });
    expect(t.totalVolume()).toBe(100);

    t.controller.handle({ type: 'apply', runId: 2, settings: DEFAULTS });
    vi.advanceTimersByTime(5_000);

    expect(t.created).toHaveLength(1);
    expect(t.generators[0].batchSizes.length).toBe(2);
    expect(t.messages.at(-1)).toEqual({ type: 'error', runId: 2, phase: 'run', message });
  });

  it('[RUN-19] keeps the previous run going under the new runId when the generator rejects the settings', () => {
    const t = setup({ rejectAfter: 1 });
    t.controller.handle({ type: 'apply', runId: 1, settings: DEFAULTS });
    vi.advanceTimersByTime(500);

    t.controller.handle({ type: 'apply', runId: 2, settings: { ...DEFAULTS, instrumentCount: 0 } });
    expect(t.messages.slice(-3)).toEqual([
      {
        type: 'error',
        runId: 2,
        phase: 'run',
        message:
          'Settings rejected by the generator: instrument count must be between 1 and 50, got 0. The previous run continues.',
      },
      { type: 'status', runId: 2, state: 'running' },
      expect.objectContaining({ type: 'snapshot', runId: 2 }),
    ]);
    expect(t.totalVolume()).toBe(100);
    vi.advanceTimersByTime(500);

    expect(t.generators[0].freed).toBe(false);
    expect(t.generators[0].batchSizes.length).toBe(2);
    expect(t.snapshots().at(-1)).toMatchObject({ runId: 2 });
    expect(t.totalVolume()).toBe(200);
  });

  it('[RUN-20] reports rejected settings without starting anything when there is no previous run', () => {
    const t = setup({ rejectAfter: 0 });

    t.controller.handle({ type: 'apply', runId: 1, settings: { ...DEFAULTS, instrumentCount: 0 } });
    vi.advanceTimersByTime(5_000);

    expect(t.messages).toEqual([
      {
        type: 'error',
        runId: 1,
        phase: 'run',
        message:
          'Settings rejected by the generator: instrument count must be between 1 and 50, got 0',
      },
    ]);
  });
});
