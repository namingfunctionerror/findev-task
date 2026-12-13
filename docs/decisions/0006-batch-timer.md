# 0006. Batch timer in the Worker

- Status: Accepted, revised 2026-12-13 (option 3 → option 4 after the measurement below; verified)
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
3. **`setTimeout` after each batch, minus the time the batch took.** (first
   choice, replaced on 2026-12-13)
   The batch time is measured with the injected monotonic clock
   (`performance.now()` in the Worker). Missed time is never made up with a
   burst.
4. **Deadline-based `setTimeout`** (next start = previous planned start +
   interval). Also absorbs timer lateness, at the cost of a little more state.
   (chosen since 2026-12-13)

## Decision
Option 4. The next batch is planned one
interval after the previous *planned* start, on the injected monotonic clock
(`performance.now()` in the Worker). If that moment has already passed, the
next batch runs at once and the plan restarts from now, so missed time is
never made up with a burst. After Apply and Resume the first batch runs one
interval later, so repeated Pause/Resume clicks do not generate extra batches.
Pause cancels the pending timer; no batch is generated for the paused time.

## Consequences
- The nominal rate holds even when timers fire a few milliseconds late, as
  long as a batch plus the lateness fits in one interval.
- A long stall (for example a throttled tab) loses batches instead of catching
  up, which keeps the main thread calm.
- Tests drive the timer with fake timers and a fake clock (RUN-02, RUN-05,
  RUN-24, RUN-25, RUN-47).

## Verification
Plan: at 50 instruments, 1,000 updates per batch and a 50 ms interval, measure
the real batch rate for a minute; if it is more than 2% below 20 batches/s,
switch to option 4.

2026-12-13, production build, MacBook Air M1 (16 GB), Chrome 158, foreground
tab, batches counted in the Worker over 60 s:
- Option 3: 1,147 batches in 60.0 s = **19.12/s**, 4.4% below the nominal
  rate: about 2.3 ms of timer lateness per 50 ms period. Fails the 2% bar,
  so the timer moved to option 4 (RUN-47).
- Option 4, PR preview build, same machine and method: 1,200 batches in
  60.0 s = **20.00/s**, the nominal rate. Passes the 2% bar.
