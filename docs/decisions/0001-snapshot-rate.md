# 0001. Snapshot rate from the Worker to Angular

- Status: Accepted (performance check pending, see below)
- Date: 2026-12-11

## Context
The generator can produce up to 1,000 updates every 50 ms (20,000 updates/s).
Every trade must be counted, but the UI does not need every update: people
cannot read numbers that change more than about 5–10 times per second. The
interface must stay usable as the generation rate grows.

At the default settings a batch arrives only every 500 ms, so a fixed timer
would mostly send unchanged data.

## Options
1. **Snapshot on every batch.** Simple, but at a 50 ms interval it sends
   20 messages/s, and the rate grows with the settings.
2. **Fixed timer (for example 10 Hz).** Constant rate, but at the default
   500 ms interval 4 of 5 snapshots repeat the previous one.
3. **`requestAnimationFrame` on the main thread.** Up to 60 Hz; still needs the
   Worker to send data, and the rate is far above what people can read.
4. **Snapshot after a batch, throttled to at most one per 100 ms.** (chosen)

## Decision
Option 4. The Worker posts a snapshot after a batch is aggregated, but no more
often than once per `SNAPSHOT_MIN_INTERVAL_MS = 100`. A snapshot has one row
per instrument (at most 50, the maximum instrument count).

## Consequences
- At default settings: 2 snapshots/s, exactly when data changes.
- At maximum settings: at most 10 snapshots/s, whatever the generation rate.
- Main-thread cost depends on the instrument count, not on the update rate.
- The limit is one named constant, easy to change.
- The snapshot after the last batch before a pause must still be sent, so the
  paused screen shows the final totals.

## Pending verification
Before the final submission, record one Chrome DevTools → Performance trace at
the worst settings (50 instruments, 1,000 updates per batch, 50 ms interval):
- no long tasks (> 50 ms) on the main thread;
- no visible FPS drops while the table updates.
If either fails, raise `SNAPSHOT_MIN_INTERVAL_MS` to 200–250 ms and update this
ADR with the result.
