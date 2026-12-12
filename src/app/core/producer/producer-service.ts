import { DestroyRef, inject, InjectionToken, Service, Signal, signal } from '@angular/core';
import { MetricsRow } from '../metrics/metrics-aggregator';
import {
  DEFAULT_SETTINGS,
  ProducerCommand,
  ProducerErrorPhase,
  ProducerMessage,
  ProducerSettings,
} from './producer-protocol';

/** The part of a `Worker` the service uses; tests pass a fake. */
export interface ProducerWorker {
  /** Sends a command to the Worker. */
  postMessage(command: ProducerCommand): void;
  /** Stops the Worker for good. */
  terminate(): void;
  /** Receives the Worker's messages. */
  onmessage: ((event: MessageEvent<ProducerMessage>) => void) | null;
  /**
   * Receives the Worker's `error` event. Typed as `ErrorEvent` to match the DOM
   * lib, but browsers deliver a plain `Event` when the script fails to load,
   * so the handler reads it as `Event`.
   */
  onerror: ((event: ErrorEvent) => void) | null;
}

/** Creates the producer Worker; called once per application. */
export const PRODUCER_WORKER_FACTORY = new InjectionToken<() => ProducerWorker>(
  'PRODUCER_WORKER_FACTORY',
  {
    factory: () => () =>
      new Worker(new URL('./producer.worker', import.meta.url), { type: 'module' }),
  },
);

/** What the producer is doing, as last reported by the Worker. */
export type ProducerStatus =
  | { state: 'starting' }
  | { state: 'running' }
  | { state: 'paused' }
  | { state: 'error'; phase: ProducerErrorPhase; message: string };

/**
 * The main-thread side of the producer: creates the single Worker once,
 * starts run 1 with the default settings (ADR 0008, ADR 0009), sends
 * apply / pause / resume with the current `runId`, drops every message of a
 * previous run, and exposes what the Worker reports as read-only signals.
 * The running/paused status changes only when the Worker confirms it (ADR 0010).
 */
@Service()
export class ProducerService {
  private readonly worker = inject(PRODUCER_WORKER_FACTORY)();
  /** The current run; Apply increments it. */
  private runId = 0;
  /** Set after the Worker's `error` event; the Worker is treated as gone. */
  private workerBroken = false;

  // Writable signals stay private so only this service can change them; components read the asReadonly() views below.
  private readonly _rows = signal<MetricsRow[]>([]);
  private readonly _status = signal<ProducerStatus>({ state: 'starting' });
  private readonly _settings = signal<Readonly<ProducerSettings>>(DEFAULT_SETTINGS);
  private readonly _droppedBatches = signal(0);
  private readonly _lastBatchError = signal<string | null>(null);

  /** One row per instrument from the latest snapshot; empty until the run's first one. */
  readonly rows: Signal<MetricsRow[]> = this._rows.asReadonly();
  /** What the producer is doing now. */
  readonly status: Signal<ProducerStatus> = this._status.asReadonly();
  /** Settings of the current run. */
  readonly settings: Signal<Readonly<ProducerSettings>> = this._settings.asReadonly();
  /** Batches of the current run that failed and were skipped (ADR 0008). */
  readonly droppedBatches: Signal<number> = this._droppedBatches.asReadonly();
  /** Error of the most recent dropped batch, or `null`. */
  readonly lastBatchError: Signal<string | null> = this._lastBatchError.asReadonly();

  constructor() {
    this.worker.onmessage = (event) => this.receive(event.data);
    this.worker.onerror = (event) => this.workerFailed(event);
    inject(DestroyRef).onDestroy(() => this.worker.terminate());
    // The Worker reports init errors only in answer to a command (ADR 0008).
    this.apply(DEFAULT_SETTINGS);
  }

  /**
   * Starts a new run with these settings; the previous run's values are
   * cleared at once. Does nothing after the Worker itself has failed.
   */
  apply(settings: Readonly<ProducerSettings>): void {
    if (this.workerBroken) return;
    this.runId++;
    this._settings.set({ ...settings });
    this._rows.set([]);
    this._status.set({ state: 'starting' });
    this._droppedBatches.set(0);
    this._lastBatchError.set(null);
    this.worker.postMessage({ type: 'apply', runId: this.runId, settings });
  }

  /** Asks the Worker to pause the current run. */
  pause(): void {
    if (this.workerBroken) return;
    this.worker.postMessage({ type: 'pause', runId: this.runId });
  }

  /** Asks the Worker to resume the current run. */
  resume(): void {
    if (this.workerBroken) return;
    this.worker.postMessage({ type: 'resume', runId: this.runId });
  }

  private receive(message: ProducerMessage): void {
    if (message.runId !== this.runId) return;
    switch (message.type) {
      case 'snapshot':
        this._rows.set(message.rows);
        this._droppedBatches.set(message.droppedBatches);
        this._lastBatchError.set(message.lastBatchError);
        break;
      case 'status':
        this._status.set({ state: message.state });
        break;
      case 'error':
        this._status.set({ state: 'error', phase: message.phase, message: message.message });
        break;
    }
  }

  /**
   * The Worker script failed to load, or an error escaped the run controller.
   * Either way the Worker's state is unknown: it is terminated, later commands
   * are not sent, and the error stays on screen until a reload (ADR 0011).
   */
  private workerFailed(event: Event): void {
    this.workerBroken = true;
    this.worker.terminate();
    const base = 'The producer Worker failed to start or crashed';
    const detail = event instanceof ErrorEvent ? event.message : '';
    this._status.set({
      state: 'error',
      phase: 'init',
      message: detail ? `${base}: ${detail}` : `${base}.`,
    });
  }
}
