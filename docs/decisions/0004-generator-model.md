# 0004. Market data generator model

- Status: Accepted
- Date: 2026-12-11

## Context
The Rust/Wasm generator produces market updates: one simulated trade plus the
current bid/ask snapshot. The spec requires per-instrument state between
calls, batches of the requested size, prices that evolve from previous values,
positive prices, `bid < ask`, positive trade quantities, nonnegative book
quantities, and a trade price equal to the update's bid or ask. It states that
no realistic exchange model is required. Rates range from 0.5 to 20,000
updates per second.

## Options
Price evolution:
1. **Additive random walk in cents.** (chosen) Each update moves the mid
   price by a small random number of cents. Simplest to implement, test and
   explain.
2. **Percentage random walk with mean reversion.** Steps scale with the price,
   and a pull toward the start price keeps it in a band at any rate. More
   realistic, more parameters.
3. **Order-flow model.** Trades move the price. Most realistic, most code and
   tuning; not required by the spec.

Trade side (bid or ask):
1. **Fair coin, 50/50.**
2. **Coin tilted by the order-book imbalance.** (chosen) More waiting buyers
   make buyer-initiated trades (at the ask) more likely, as observed on real
   markets. One line of code, and the dashboard's imbalance metric is linked
   to the trades.

Random number generator:
1. **Own SplitMix64.** (chosen) A published algorithm, about 10 lines, no
   dependencies, with reference outputs to test against.
2. **`rand_pcg` crate.** Stable output too, but an extra dependency for the
   same result.
3. **`rand::SmallRng`.** Its algorithm may change between `rand` versions, so
   tests with a fixed seed could break.

## Decision
One update, in order:
1. **Instrument:** uniform random index `0..N-1`; repeats within a batch are
   allowed.
2. **Mid price:** `mid = max(mid + step, MIN_PRICE_CENTS)`, where `step` is
   uniform in `-2..=+2` cents and `MIN_PRICE_CENTS = 1`. The step is the same
   for every instrument. The model has no upper bound; a technical overflow
   guard caps the mid at `MAX_MID_CENTS = i32::MAX / 2` (about $10.7M), so
   `ask = bid + spread` always fits in the `Int32Array` transport. A ±2-cent
   walk would need around 10^18 steps to reach it, so it is unreachable in
   practice; it turns "prices stay positive and `bid < ask`" from a
   probability into a guarantee (CLAUDE.md Rust rule 6).
3. **Spread:** random, 1–10 basis points (0.01–0.1%) of the mid, at least
   1 cent. `bid = max(mid - spread / 2, 1)`, `ask = bid + spread`, so
   `0 < bid < ask` always holds.
4. **Book quantities:** bid and ask quantities each take a small random step
   from their previous values, clamped to `0..=5000`, so the imbalance changes
   smoothly.
5. **Trade side:** `imbalance = (bidQty - askQty) / (bidQty + askQty)`;
   probability of a trade at the ask = `50% + 25% × imbalance` (25%–75%),
   computed in integer per-mille. When both quantities are 0 the coin is fair.
6. **Trade price and size:** the ask for a buyer-initiated trade, the bid for
   a seller-initiated one. Size is uniform 1–100; about 5% of trades are
   blocks of ×10.
7. Write the 7 ints into the batch buffer (layout in `UPDATE_STRIDE`).

Run setup:
- Start prices: random per instrument, $10–$500, derived from the seed.
- Symbols: a fixed list of 50 fictional tickers in Rust; Wasm exposes the
  index → symbol mapping.
- Seed: the Worker passes a fresh seed per run (`crypto.getRandomValues`);
  tests pass a fixed seed, so output is deterministic.
- Instrument count (1–50) and batch size (1–1,000) are validated at the
  wasm-bindgen boundary and return an error, never a panic.

## Consequences
- Trades do not move the price; the last trade price follows the mid because
  it is always the bid or the ask around it.
- With one fixed step, a $10 instrument moves visibly (0.2% per step) and a
  $500 instrument barely moves. Accepted for simplicity.
- A random walk drifts roughly as `step × √steps` (σ ≈ 1.41 cents per
  step): about $5 per hour per instrument at default settings (5
  instruments). At the maximum rate (20,000 updates/s) the updates are shared
  between instruments: about $120 per hour with one instrument, $54 with 5
  and $17 with 50. A
  cheap instrument can therefore sit at the 1-cent floor for a while; prices
  stay positive by construction.
- The trade side is not a separate field: it is visible as
  `price == ask` (buyer-initiated) or `price == bid` (seller-initiated). The
  dashboard metrics do not need it.
- Not modeled, by design: percentage price moves, price impact of trades,
  multiple book levels, volatility clustering.
- Every invariant is checked by GEN-xx tests over a long run with a fixed
  seed.
