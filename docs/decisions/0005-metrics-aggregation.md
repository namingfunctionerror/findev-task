# 0005. Metrics aggregation in the Worker

- Status: Accepted
- Date: 2026-12-11

## Context
The dashboard shows five metrics per instrument: last price, bid–ask spread,
cumulative volume, VWAP and order-book imbalance. Every generated trade must
count towards volume and VWAP, but no event history may be kept. The Worker
receives each batch from Wasm as a flat `Int32Array`, 7 ints per update
(instrument index, trade price in cents, trade quantity, bid in cents, ask in
cents, bid quantity, ask quantity), and sends snapshots to Angular at most
once per 100 ms (ADR 0001). The architecture invariants already place the
aggregates in the Worker.

## Options
Where the math runs:
1. **Pure TypeScript in the Worker (chosen).** Trivial formulas, readable
   tests next to the Angular code, the Rust crate stays a pure generator.
2. Rust/Wasm. Exact `i64` sums, but it mixes generation and metrics and widens
   the Wasm boundary.

Number type for the sums:
1. **`number` (chosen).** Exact for integers up to 2^53 ≈ 9×10^15. At the
   maximum rate (1,000 updates per batch every 50 ms = 20,000 trades/s, all on
   one instrument), an average trade quantity of ≈ 73 from the generator's
   bounds (0.95 × 50.5 + 0.05 × 505) and a price around $500, the notional
   grows by ≈ 7.3×10^10 cents/s and stays exact for tens of hours (≈ 34 h at a
   constant $500; less if the price drifts up). After that the VWAP error is
   still far below one cent.
2. `BigInt`. Always exact, but allocates on every addition in the hot loop
   and is not JSON-serializable.

Per-instrument state layout:
1. **Array of small mutable records (chosen).** Easiest to read.
2. Struct of typed arrays (`Float64Array` per field). Slightly more
   cache-friendly, but with at most 50 instruments the gain is not measurable.

What a snapshot carries:
1. **Derived values (chosen):** `lastPriceCents`, `spreadCents`, `volume`,
   `vwapCents` (unrounded), `imbalance`, each `null` when unavailable. The UI
   only formats. All math lives in one tested place.
2. Raw sums, with the UI dividing. Splits the math across two threads.

Input validation:
1. **Validate every batch (chosen):** length is a multiple of 7 and every
   instrument index is in range, checked before anything is applied; a bad
   batch throws and changes nothing. Costs one pass over the indices and
   catches a layout mismatch between Rust and TypeScript.
2. Trust the generator.

## Decision
A pure TypeScript `MetricsAggregator(symbols)` with `applyBatch(Int32Array)`
and `snapshot(): MetricsRow[]`. Per instrument it keeps the last trade price,
the latest bid/ask and their quantities, the cumulative volume and the
cumulative notional (`Σ priceCents × quantity`). Spread, VWAP and imbalance
are derived only when a snapshot is taken. A zero denominator gives `null`
(shown as `—`); before any data every value is `null` and volume is 0.

## Consequences
- Memory is O(instruments); no event history.
- Apply creates a new aggregator sized to the new instrument count;
  Pause/Resume leave it untouched (it simply receives no batches).
- A validation error surfaces as a producer error.
- The update layout is defined twice: `UPDATE_STRIDE` in Rust (exported as
  `updateStride()`) and in `src/app/core/market-update.ts`. Planned for the
  Worker change: a unit test compares the compiled Wasm's `updateStride()`
  with the TypeScript `UPDATE_STRIDE`, so CI fails when the two drift apart
  (CI builds the Wasm before the tests). At runtime a mismatch must not take
  the app down; how the Worker reports it is decided in that change.
- The aggregator has no Angular or Worker dependencies, so it is unit-tested
  directly. Wiring it into the Worker and display formatting are separate
  changes.
