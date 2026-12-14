import { MetricsRow } from '../metrics/metrics-aggregator';

/** Applied producer settings (docs/requirements.md §2). */
export interface ProducerSettings {
  /** Number of instruments, 1–50. */
  instrumentCount: number;
  /** Market updates in each batch, 1–1,000. */
  updatesPerBatch: number;
  /** Requested time between batches in milliseconds, 50–2,000. */
  batchIntervalMs: number;
}

/** Settings the application starts with (docs/requirements.md §2). */
export const DEFAULT_SETTINGS: Readonly<ProducerSettings> = Object.freeze({
  instrumentCount: 5,
  updatesPerBatch: 100,
  batchIntervalMs: 500,
});

/** Main thread → Worker. Every command names the run it belongs to. */
export type ProducerCommand =
  | { type: 'apply'; runId: number; settings: ProducerSettings }
  | { type: 'pause'; runId: number }
  | { type: 'resume'; runId: number };

/**
 * Kind of producer error, which decides what the user can do (ADR 0008):
 * - `init`: the Wasm module did not load; nothing works until a reload.
 * - `run`: the run stopped; Apply starts a new one.
 * - `fatal`: the Wasm module trapped; every later command fails until a reload.
 */
export type ProducerErrorPhase = 'init' | 'run' | 'fatal';

/** Worker → main thread. Every message carries the `runId` it belongs to. */
export type ProducerMessage =
  | {
      type: 'snapshot';
      runId: number;
      rows: MetricsRow[];
      /** Batches of this run that failed and were skipped (ADR 0008). */
      droppedBatches: number;
      /** Error of the most recent dropped batch, or `null` when none was dropped. */
      lastBatchError: string | null;
    }
  | { type: 'status'; runId: number; state: 'running' | 'paused' }
  | { type: 'error'; runId: number; phase: ProducerErrorPhase; message: string };
