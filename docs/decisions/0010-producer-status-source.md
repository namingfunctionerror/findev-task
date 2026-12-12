# 0010. The Worker is the only source of the running/paused status

- Status: Accepted
- Date: 2026-12-12

## Context
The Pause/Resume control sends `pause` or `resume` to the Worker, which stops
or restarts its batch timer and answers with a `status` message (ADR 0008,
RUN-03, RUN-28). The main thread has to decide when its `status` signal
changes.

## Options
1. **Confirmed: change the status only when the Worker's `status` arrives.**
   (chosen) One source of truth: the side that actually stopped the timer.
2. **Optimistic: set `paused` / `running` on the main thread at once**, then
   reconcile with the Worker's answer. The control reacts instantly, but there
   are two sources of truth, and a failure between the command and the answer
   (for example a Wasm trap) leaves the UI showing a state the Worker is not in.

## Decision
Option 1. `pause()` and `resume()` only post the command with the current
`runId`; `status` changes when the Worker answers. Repeated clicks are safe,
because the Worker ignores a second `pause` while paused (RUN-28).

## Consequences
- The status shown is always what the Worker is really doing.
- The round trip to a local Worker takes milliseconds, so nobody sees the
  delay. If the Worker ever moves behind a slower channel (a busy Worker, a
  server, a shared worker with many clients) and the delay becomes visible,
  add optimistic updates: a pending state on the control, reconciled with the
  Worker's answer.
- Test: RUN-34.
