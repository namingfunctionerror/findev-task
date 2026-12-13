# Generator parameters

Every tunable value of the market data producer, where it comes from, and
whether a reason for the exact number is written down. Code identifiers are
Rust constants in `generator/src/market.rs` unless noted otherwise.

**Source** column:
- **Spec**: given in `docs/requirements.md`.
- **Ours**: our decision (ADR 0004 unless noted).
- **Ours (from spec)**: the spec sets the rule, we picked the concrete value.

**Rationale** column: ✅ a reason for this value is recorded,
⚠️ partial (the idea is recorded, the number is not), ❌ none recorded.

## 1. Producer settings (user-editable)

| Identifier | Name | Default | Bounds | Source | Rationale |
|---|---|---:|---|---|---|
| `MIN_INSTRUMENTS`, `MAX_INSTRUMENTS` | Instrument count | 5 | 1–50, integer | Spec §2 | ✅ spec |
| `MIN_BATCH_SIZE`, `MAX_BATCH_SIZE` | Updates per batch | 100 | 1–1,000, integer | Spec §2 | ✅ spec |
| _(settings form, not implemented yet)_ | Batch interval | 500 ms | 50–2,000 ms, integer | Spec §2 | ✅ spec |

Derived: the nominal rate is 0.5–20,000 updates per second across all
instruments (200/s at defaults). The batch interval is not passed to Wasm; the
Worker's timer uses it.

## 2. Market model (Rust)

| Identifier | Name | Value | Bounds / behaviour | Source | Rationale |
|---|---|---:|---|---|---|
| `START_PRICE_MIN_CENTS`, `START_PRICE_MAX_CENTS` | Start price range | 1,000–50,000 ¢ | $10–$500, uniform per instrument, from the seed | Ours | ❌ |
| `MAX_STEP_BPS` | Max mid-price step per update | 2 bps (0.02%) | `mid = mid × (1 + step / 10,000)`, step uniform integer in −2..=+2 bps, same for every instrument; mid kept internally in integer micro-cents (1/1,000,000 ¢), emitted prices rounded to the nearest cent | Ours (changed 2026-12-12 from a fixed ±2 ¢ step) | ⚠️ percentage steps argued (real prices move in percent, fixed cents froze expensive instruments); the value 2 bps gives about ±5% per hour at defaults, not argued further |
| `MICROCENTS_PER_CENT` | Internal price precision | 1,000,000 | Mid stored as `i64` micro-cents; step computed in integers, under 1 micro-cent lost per step | Ours | ✅ cheap instruments' sub-cent steps accumulate instead of rounding to 0 |
| `MIN_PRICE_CENTS` | Price floor | 1 ¢ | Internal mid clamped to ≥ 1 ¢; also the bid floor | Ours (from spec: prices positive) | ✅ smallest positive price |
| `MAX_MID_CENTS` | Overflow guard for the mid | `i32::MAX / 2` (≈ $10.7M) | Technical cap; reachable only after tens of hours at the maximum rate | Ours | ✅ keeps `ask` inside `Int32Array` |
| `MIN_SPREAD_BPS`, `MAX_SPREAD_BPS` | Spread | 1–10 bps | 0.01–0.1% of mid, uniform integer per update, at least 1 ¢ | Ours | ❌ (the spec example, 4 ¢ at $102 ≈ 3.9 bps, falls inside) |
| `MAX_BOOK_QUANTITY` | Book quantity cap | 5,000 | Bid and ask quantity in 0..=5,000; start uniform in that range | Ours (from spec: lower bound 0) | ✅ a cap keeps quantities from growing without bound; 5,000 is several times the largest block trade (1,000), so the book stays larger than any single trade |
| `BOOK_QUANTITY_STEP` | Book quantity step per update | 100 | Uniform in −100..=+100, clamped | Ours | ✅ 2% of the cap: a full sweep 0 → 5,000 takes at least 50 updates, so the imbalance drifts smoothly across −1..+1 instead of jumping |
| `MIN_TRADE_QUANTITY`, `MAX_TRADE_QUANTITY` | Regular trade size | 1–100 | Uniform | Ours (from spec: positive) | ❌ |
| `BLOCK_TRADE_PER_MILLE` | Block trade chance | 50 ‰ | 5% of trades | Ours | ❌ |
| `BLOCK_TRADE_MULTIPLIER` | Block trade multiplier | 10 | Block size 10–1,000 | Ours | ❌ |
| `FAIR_PER_MILLE`, `MAX_TILT_PER_MILLE` | Trade-side probability | 500 ‰ ± 250 ‰ | P(trade at ask) = 50% + 25% × imbalance, so 25%–75%; 50% when the book is empty | Ours | ⚠️ the tilt is argued (real markets, links trades to the imbalance metric); 25% is not |
| _(algorithm)_ | Instrument choice | – | Uniform index 0..N−1, repeats allowed | Ours (spec allows repeats) | ✅ simplest |
| `symbols.rs` | Symbols | 50 fixed fictional tickers | Index → symbol mapping exposed to JS | Ours (from spec: max 50) | ✅ |
| `Producer::new(seed: u32, …)` | Seed | fresh per run | `crypto.getRandomValues` in the Worker; fixed in tests | Ours | ✅ deterministic tests |

Internal unit constants (`BPS_PER_UNIT = 10,000`, `PER_MILLE = 1,000`) are
definitions, not parameters.

## 3. Transport and Worker

| Identifier | Name | Value | Bounds / behaviour | Source | Rationale |
|---|---|---:|---|---|---|
| `UPDATE_STRIDE` (`lib.rs`; TS copy `src/app/core/market-update.ts` comes with the metrics branch) | Ints per update | 7 | Flat `Int32Array`: instrument, price, qty, bid, ask, bid qty, ask qty | Ours (spec lets us pick the transport; fields from the spec example) | ✅ ADR 0005 |
| `SNAPSHOT_MIN_INTERVAL_MS` | Snapshot throttle | 100 ms | ≤ 10 snapshots/s to Angular, sent after a batch | Ours, ADR 0001 | ✅ readability; DevTools check pending |
| _(metrics aggregator)_ | Notional sum type | JS `number` | Exact up to 2^53 ≈ 9×10^15 | Ours, ADR 0005 | ✅ |

## 4. Effects of these values

Numbers below follow from section 2; they are not separate settings.

- **Price drift.** One step has σ ≈ 1.41 bps, so a price drifts by about
  `1.41 bps × √(updates of that instrument)` in percentage (log) terms: about
  **±5% per hour** per instrument at defaults; at the maximum rate about
  ×/÷3 per hour with one instrument, ×/÷1.7 with 5, ±18% with 50.
- **Cheap vs expensive instruments.** Steps are in percent, so every
  instrument moves alike relative to its price. A $10 instrument moves about
  0.2 ¢ per step; the fractions accumulate internally and the emitted price
  changes by 1 ¢ less often. A $500 instrument moves up to 10 ¢ per step.
- **Median drifts down.** A multiplicative walk keeps the mean but its median
  slides down by about σ²/2 per step: negligible at defaults, roughly halving
  the median in an hour at the maximum rate with one instrument.
- **1-cent spread below $20.** `spread = floor(mid × bps / 10,000)`, at least
  1 ¢, so every instrument under $20 always shows a 1 ¢ spread.
- **Trade size.** The largest single trade is 1,000 units (block of 100 × 10).
  The mean trade is about 73 units.
- **Notional precision.** At 20,000 trades/s on one instrument near $500, the
  notional sum stays exact for about 34 hours of non-stop running; after that
  the VWAP error is still far below one cent (ADR 0005). The horizon shrinks
  in proportion if the price drifts up (about 11 hours at an average of
  $1,500), which is possible at the maximum rate with one instrument.
- **No upper price bound** in the model; only the overflow guard. At the
  maximum rate the 1 ¢ floor and the guard can be reached after tens of hours.

## 5. Values without a recorded reason

These are the candidates to justify, retune or mention as "arbitrary but
harmless" in the interview: start price range ($10–$500), the exact 2 bps
step, spread 1–10 bps, trade size 1–100, blocks 5% × 10, and the 25% tilt.
