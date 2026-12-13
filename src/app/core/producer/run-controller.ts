import { MetricsAggregator } from '../metrics/metrics-aggregator';
import { errorMessage } from './error-message';
import { ProducerCommand, ProducerMessage, ProducerSettings } from './producer-protocol';

/** Minimum time between two snapshots posted to the main thread (ADR 0001). */
export const SNAPSHOT_MIN_INTERVAL_MS = 100;

/** Failed batches in a row after which a run stops (ADR 0008). */
export const MAX_CONSECUTIVE_FAILED_BATCHES = 10;

/** The part of the Wasm `Producer` the run controller uses. */
export interface BatchGenerator {
  /** Next `size` updates as a flat `Int32Array`, `UPDATE_STRIDE` ints each. */
  nextBatch(size: number): Int32Array;
  /** One symbol per instrument index. */
  symbols(): string[];
  /** Releases the Wasm memory of this generator. */
  free(): void;
}

/** What the run controller needs from its environment; injected so tests can fake it. */
export interface RunControllerDeps {
  /** Creates the generator of a new run. */
  createGenerator(seed: number, instrumentCount: number): BatchGenerator;
  /** Sends a message to the main thread. */
  post(message: ProducerMessage): void;
  /** Seed for the next run's generator. */
  nextSeed(): number;
  /** Monotonic time in milliseconds. */
  now(): number;
}

/** State of the current run; replaced as a whole on every Apply. */
interface Run {
  runId: number;
  settings: ProducerSettings;
  generator: BatchGenerator;
  metrics: MetricsAggregator;
  droppedBatches: number;
  consecutiveFailures: number;
  lastBatchError: string | null;
}

/**
 * Owns the producer run inside the Worker: generates a batch per interval,
 * feeds every batch into the run's metrics, and posts throttled snapshots
 * (ADR 0001). Apply replaces the run; Pause and Resume keep its totals.
 *
 * Errors (ADR 0008): a failed batch is dropped and counted, and generation
 * goes on; `MAX_CONSECUTIVE_FAILED_BATCHES` failures in a row stop the run.
 * Settings the generator rejects stop the previous run with an error. A Wasm
 * trap stops everything for good.
 */
export class RunController {
  private run: Run | null = null;
  private batchTimer: ReturnType<typeof setTimeout> | null = null;
  /** Planned start of the next batch on the injected clock (ADR 0006). */
  private nextBatchAt = 0;
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSnapshotAt = Number.NEGATIVE_INFINITY;
  /** Set after a Wasm trap; every later command is answered with it. */
  private fatalError: string | null = null;

  constructor(private readonly deps: RunControllerDeps) {}

  /** Executes one command from the main thread. */
  handle(command: ProducerCommand): void {
    if (this.fatalError !== null) {
      this.postError(command.runId, this.fatalError, 'fatal');
      return;
    }
    switch (command.type) {
      case 'apply':
        this.apply(command.runId, command.settings);
        break;
      case 'pause':
        this.pause(command.runId);
        break;
      case 'resume':
        this.resume(command.runId);
        break;
    }
  }

  private apply(runId: number, settings: ProducerSettings): void {
    let generator: BatchGenerator;
    try {
      generator = this.deps.createGenerator(this.deps.nextSeed(), settings.instrumentCount);
    } catch (error) {
      if (error instanceof WebAssembly.RuntimeError) {
        this.crash(runId, error);
      } else {
        this.rejectSettings(runId, error);
      }
      return;
    }
    this.stop();
    this.run?.generator.free();
    this.run = {
      runId,
      settings,
      generator,
      metrics: new MetricsAggregator(generator.symbols()),
      droppedBatches: 0,
      consecutiveFailures: 0,
      lastBatchError: null,
    };
    this.deps.post({ type: 'status', runId, state: 'running' });
    this.postSnapshot();
    this.scheduleFirstBatch(settings.batchIntervalMs);
  }

  /**
   * The generator refused the new settings. The previous run stops (the main
   * thread already dropped it for the new runId), and the new run gets the error.
   */
  private rejectSettings(runId: number, error: unknown): void {
    this.stop();
    this.run?.generator.free();
    this.run = null;
    this.postError(runId, `Settings rejected by the generator: ${errorMessage(error)}`);
  }

  /** Commands for another run than the current one are ignored. */
  private pause(runId: number): void {
    if (this.run?.runId !== runId || this.batchTimer === null) return;
    this.stop();
    this.postSnapshot();
    this.deps.post({ type: 'status', runId: this.run.runId, state: 'paused' });
  }

  private resume(runId: number): void {
    const run = this.run;
    if (run?.runId !== runId || this.batchTimer !== null) return;
    this.deps.post({ type: 'status', runId, state: 'running' });
    this.scheduleFirstBatch(run.settings.batchIntervalMs);
  }

  /** Cancels the pending batch and snapshot; the run and its totals stay. */
  private stop(): void {
    if (this.batchTimer !== null) clearTimeout(this.batchTimer);
    if (this.snapshotTimer !== null) clearTimeout(this.snapshotTimer);
    this.batchTimer = null;
    this.snapshotTimer = null;
  }

  /** After Apply and Resume the first batch runs one full interval later. */
  private scheduleFirstBatch(intervalMs: number): void {
    this.nextBatchAt = this.deps.now() + intervalMs;
    this.scheduleBatch(intervalMs);
  }

  /**
   * Plans the next batch one interval after the previous planned start, so
   * both the batch time and a late timer are absorbed. When that start has
   * already passed, the next batch runs at once and the plan restarts from
   * now: missed batches are never made up with a burst.
   */
  private scheduleNextBatch(intervalMs: number): void {
    const now = this.deps.now();
    this.nextBatchAt = Math.max(this.nextBatchAt + intervalMs, now);
    this.scheduleBatch(this.nextBatchAt - now);
  }

  private scheduleBatch(delayMs: number): void {
    this.batchTimer = setTimeout(() => this.generateBatch(), delayMs);
  }

  private generateBatch(): void {
    const run = this.run;
    if (!run) return;
    try {
      run.metrics.applyBatch(run.generator.nextBatch(run.settings.updatesPerBatch));
      run.consecutiveFailures = 0;
    } catch (error) {
      if (error instanceof WebAssembly.RuntimeError) {
        this.postSnapshot();
        this.crash(run.runId, error);
        return;
      }
      run.droppedBatches++;
      run.consecutiveFailures++;
      run.lastBatchError = errorMessage(error);
      if (run.consecutiveFailures >= MAX_CONSECUTIVE_FAILED_BATCHES) {
        this.endRun(
          run,
          `Generation stopped after ${run.consecutiveFailures} failed batches in a row. ` +
            `Last error: ${run.lastBatchError}`,
        );
        return;
      }
    }
    this.requestSnapshot();
    this.scheduleNextBatch(run.settings.batchIntervalMs);
  }

  /** Stops the run for good: final snapshot, error, Wasm memory released. */
  private endRun(run: Run, message: string): void {
    this.stop();
    this.postSnapshot();
    this.postError(run.runId, message);
    run.generator.free();
    this.run = null;
  }

  /**
   * After a trap the Wasm instance is in an unknown state, so neither this
   * generator nor a new one from the same module can be trusted. `free()` is
   * skipped on purpose: it would run more code on that broken instance.
   */
  private crash(runId: number, error: WebAssembly.RuntimeError): void {
    this.stop();
    this.fatalError = `The generator crashed and cannot continue: ${error.message}`;
    this.postError(runId, this.fatalError, 'fatal');
    this.run = null;
  }

  private postError(runId: number, message: string, phase: 'run' | 'fatal' = 'run'): void {
    this.deps.post({ type: 'error', runId, phase, message });
  }

  /** Posts a snapshot now, or once the throttle interval has passed. */
  private requestSnapshot(): void {
    if (this.snapshotTimer !== null) return;
    const wait = this.lastSnapshotAt + SNAPSHOT_MIN_INTERVAL_MS - this.deps.now();
    if (wait <= 0) {
      this.postSnapshot();
    } else {
      this.snapshotTimer = setTimeout(() => this.postSnapshot(), wait);
    }
  }

  private postSnapshot(): void {
    if (this.snapshotTimer !== null) clearTimeout(this.snapshotTimer);
    this.snapshotTimer = null;
    const run = this.run;
    if (!run) return;
    this.lastSnapshotAt = this.deps.now();
    this.deps.post({
      type: 'snapshot',
      runId: run.runId,
      rows: run.metrics.snapshot(),
      droppedBatches: run.droppedBatches,
      lastBatchError: run.lastBatchError,
    });
  }
}
