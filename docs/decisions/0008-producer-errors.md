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
- **Settings rejected by the generator on Apply:** the previous run stops and
  is freed, and the new runId gets an `error` message. Continuing the old run
  was considered, but the main thread has already moved to the new runId, so
  the old totals would show up as the new run's, against §2 of the spec. The
  settings form validates the same ranges, so this is a last line of defence.
- **Final errors:** a failed Wasm load or stride mismatch answers every command
  with an `error` of phase `init`. A Wasm trap, in `nextBatch` or in the `Producer`
  constructor, stops the run and answers every later command with an `error`,
  because the module's memory is in an unknown state. For the same reason the
  trapped generator is not freed: `free()` would run more code on that
  instance.
- **Contract with the main thread:** the Worker reports errors only in answer
  to a command, because every message needs a `runId` and only the main thread
  assigns them. `ProducerService` therefore sends `apply` with the default
  settings right after creating the Worker (docs/requirements.md §2: the app
  starts with the defaults), without waiting for a status; an init failure
  then arrives as the answer to that first command.

## Consequences
- Trades of a dropped batch are not counted; the counter makes that visible.
- The UI needs three presentations: a warning (dropped batches), a run error
  (stopped; Apply restarts) and an init or fatal error (nothing works; reload).
- Tests: RUN-11, RUN-12, RUN-14–RUN-18, RUN-20–RUN-23, RUN-27. The startup
  contract is tested with `ProducerService` (RUN-29, APP-07).
- A Worker that fails as a whole (its own `error` event) is handled on the
  main thread: ADR 0011.

## Revision: fatal phase and a polite warning (2026-12-13)
Spec review found that after a Wasm trap the UI said "Apply settings to start
a new run", although every later command, Apply included, gets the same
error. The user approved two changes:
- A trap is reported with a third error phase, `fatal` (`init` | `run` |
  `fatal`), both when it happens and when later commands are answered. The
  UI shows "Reload the page to start a new run." for it; `run` keeps the
  Apply hint. Rewording the `run` hint for every run error was the
  alternative, but it would send users to a reload they do not need after
  an error storm or rejected settings. Tests: RUN-18, RUN-23, UI-35.
- The dropped-batch warning is a polite `role="status"` line (Panel
  `warning` input), not `role="alert"`, so a screen reader is not
  interrupted each time the count grows. Stopped-producer errors stay
  alerts. Tests: UI-22, UI-25, UI-36.
