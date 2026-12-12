# 0008. Producer errors without stopping the dashboard

- Status: Accepted
- Date: 2026-12-12

## Context
Things that can fail inside the Worker: loading the Wasm module, the update
stride check (ADR 0005), the Wasm `Producer` rejecting settings or a batch
size with a `JsError`, the metrics aggregator rejecting a batch, and a Wasm
trap (a Rust panic or other fatal fault). The spec asks for meaningful
initialization errors; in a real dashboard a single bad batch should not take
the whole screen down.

## Options
1. **Stop the run on any error.** Simple and safe, but one bad batch freezes
   the dashboard until the next Apply.
2. **Terminate the Worker and create a new one.** Breaks the "one Worker"
   invariant and loses the run.
3. **Classify errors; skip what is recoverable and stop on what is not.**
   (chosen)

## Decision
- **Failed batch** (`nextBatch` throws, or the aggregator rejects the batch,
  which it validates before applying anything): the batch is dropped and the
  run goes on. Each snapshot carries `droppedBatches` and `lastBatchError`, so
  the UI can show a non-blocking warning without extra messages.
- **Error storm:** after `MAX_CONSECUTIVE_FAILED_BATCHES = 10` failures in a
  row the run stops (final snapshot, `error` message with phase `run`,
  `generator.free()`). The generator is deterministic, so a repeating failure
  is a bug, not noise. A successful batch resets the count.
- **Settings rejected by the generator on Apply:** the previous run keeps
  going, under the new runId because the main thread drops the old one; an
  `error` message explains it. Without a previous run, only the error is
  posted. (The settings form validates the same ranges, so this is a last line
  of defence.)
- **Final errors:** a failed Wasm load or stride mismatch answers every command
  with an `error` of phase `init`. A Wasm trap, in `nextBatch` or in the `Producer`
  constructor, stops the run and answers every later command with an `error`,
  because the module's memory is in an unknown state.

## Consequences
- Trades of a dropped batch are not counted; the counter makes that visible.
- The UI needs three presentations: a warning (dropped batches), a run error
  (stopped; Apply restarts) and an init error (nothing works; reload).
- A run continued after rejected settings keeps its old totals under the new
  runId, so in that case Apply does not clear the table.
- Tests: RUN-11, RUN-12, RUN-14–RUN-23.
