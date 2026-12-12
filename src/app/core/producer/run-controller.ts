import { MetricsAggregator } from '../metrics/metrics-aggregator';
import { ProducerCommand, ProducerMessage, ProducerSettings } from './producer-protocol';

/** Minimum time between two snapshots posted to the main thread (ADR 0001). */
export const SNAPSHOT_MIN_INTERVAL_MS = 100;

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
}

/**
 * Owns the producer run inside the Worker: generates a batch per interval,
 * feeds every batch into the run's metrics, and posts throttled snapshots
 * (ADR 0001). Apply replaces the run; Pause and Resume keep its totals.
 */
export class RunController {
  private run: Run | null = null;
  private batchTimer: ReturnType<typeof setTimeout> | null = null;
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSnapshotAt = Number.NEGATIVE_INFINITY;

  constructor(private readonly deps: RunControllerDeps) {}

  /** Executes one command from the main thread. */
  handle(command: ProducerCommand): void {
    switch (command.type) {
      case 'apply':
        this.apply(command.runId, command.settings);
        break;
      case 'pause':
        this.pause();
        break;
      case 'resume':
        this.resume();
        break;
    }
  }

  private apply(runId: number, settings: ProducerSettings): void {
    this.stop();
    this.run?.generator.free();
    this.run = null;
    const generator = this.deps.createGenerator(this.deps.nextSeed(), settings.instrumentCount);
    this.run = { runId, settings, generator, metrics: new MetricsAggregator(generator.symbols()) };
    this.deps.post({ type: 'status', runId, state: 'running' });
    this.postSnapshot();
    this.scheduleBatch(settings.batchIntervalMs);
  }

  private pause(): void {
    if (!this.run || this.batchTimer === null) return;
    this.stop();
    this.postSnapshot();
    this.deps.post({ type: 'status', runId: this.run.runId, state: 'paused' });
  }

  private resume(): void {
    if (!this.run || this.batchTimer !== null) return;
    this.deps.post({ type: 'status', runId: this.run.runId, state: 'running' });
    this.scheduleBatch(this.run.settings.batchIntervalMs);
  }

  /** Cancels the pending batch and snapshot; the run and its totals stay. */
  private stop(): void {
    if (this.batchTimer !== null) clearTimeout(this.batchTimer);
    if (this.snapshotTimer !== null) clearTimeout(this.snapshotTimer);
    this.batchTimer = null;
    this.snapshotTimer = null;
  }

  private scheduleBatch(delayMs: number): void {
    this.batchTimer = setTimeout(() => this.generateBatch(), delayMs);
  }

  private generateBatch(): void {
    const run = this.run;
    if (!run) return;
    const startedAt = this.deps.now();
    run.metrics.applyBatch(run.generator.nextBatch(run.settings.updatesPerBatch));
    this.requestSnapshot();
    const spent = this.deps.now() - startedAt;
    this.scheduleBatch(Math.max(0, run.settings.batchIntervalMs - spent));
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
    if (!this.run) return;
    this.lastSnapshotAt = this.deps.now();
    this.deps.post({ type: 'snapshot', runId: this.run.runId, rows: this.run.metrics.snapshot() });
  }
}
