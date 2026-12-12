# 0006. Batch timer in the Worker

- Status: Accepted (real-world check pending, see below)
- Date: 2026-12-12

## Context
The Worker generates one batch every `batchIntervalMs` (50–2,000 ms). A
timer callback never fires early but often fires late (garbage collection,
CPU load, power saving, background-tab throttling), and the batch itself takes
time. At the fastest setting, 1,000 updates every 50 ms, the nominal rate is
20,000 updates/s; a few milliseconds per period visibly lower it.

## Options
1. **`setInterval`.** Fixed rate, but late ticks can queue up and then fire in
   a burst.
2. **`setTimeout` after each batch, with the full interval.** Simplest, but the
   real period is interval + batch time + timer lateness (a 3 ms batch at
   50 ms is about 6% below the nominal rate).
3. **`setTimeout` after each batch, minus the time the batch took.** (chosen)
   The batch time is measured with the injected monotonic clock
   (`performance.now()` in the Worker). Missed time is never made up with a
   burst.
4. Deadline-based `setTimeout` (next start = previous planned start +
   interval). Also absorbs timer lateness, at the cost of a little more state.

## Decision
Option 3. After Apply and Resume the first batch runs one interval later, so
repeated Pause/Resume clicks do not generate extra batches. Pause cancels the
pending timer; no batch is generated for the paused time.

## Consequences
- The nominal rate holds as long as timers are on time; timer lateness itself
  is not compensated.
- A long stall (for example a throttled tab) loses batches instead of catching
  up, which keeps the main thread calm.
- Tests drive the timer with fake timers and a fake clock (RUN-02, RUN-05, RUN-24, RUN-25).

## Pending verification
With the app running at 50 instruments, 1,000 updates per batch and a 50 ms
interval, measure the real batch rate for about a minute (for example, the
number of batches against elapsed time logged in the Worker). If it is more
than 2% below 20 batches/s, switch to option 4 and update this ADR.
