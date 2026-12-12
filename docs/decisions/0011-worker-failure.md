# 0011. A Worker that fails is terminated, not recreated

- Status: Accepted
- Date: 2026-12-12

## Context
ADR 0008 classifies errors inside the Worker. Something else can fail: the
Worker itself fires an `error` event on the main thread. That happens when its
script fails to load (a missing or blocked chunk, a CSP rule, a syntax error in
an old cached build) or when an uncaught error escapes the run controller at
runtime. In this app both are unlikely, because the Worker is built and
deployed together with the page; in production they do happen, for example
after a deploy while an old tab is still open. After such an event the
Worker's state is unknown, and a Worker whose script never loaded never
answers any command.

## Options
1. **Terminate it and show a fatal error until a reload.** (chosen) Apply,
   Pause and Resume do nothing afterwards. Keeps the "one Worker, created
   once" invariant.
2. **Create a new Worker on the next Apply.** Recovers from a one-off runtime
   crash, but breaks the invariant, and when the script itself fails to load
   the new Worker fails the same way.
3. **Ignore the event.** The status would stay `starting` (load failure) or
   show a run that no longer produces data (runtime crash).

## Decision
Option 1. `ProducerService` terminates the Worker, sets the status to an
error with phase `init` and stops sending commands. Phase `init` is also used
for a runtime crash, because the UI presentation it selects (ADR 0008: nothing
works; reload) is the right one: Apply cannot help without a Worker. The
message includes the browser's error text when it gives one. Browsers deliver
a plain `Event` without a message when the script fails to load, so the
service does not rely on `ErrorEvent.message`.

## Consequences
- A failed Worker releases its timers and Wasm memory at once.
- Recovery needs a page reload; the error says so through its phase.
- If one-off runtime crashes ever become common, option 2 can be added behind
  a retry limit, with a change to the "one Worker" invariant.
- Tests: RUN-37, RUN-38, RUN-41, RUN-43.
