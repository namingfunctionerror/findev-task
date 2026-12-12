# 0004. Market data generator model

- Status: Accepted
- Date: 2026-12-11, amended 2026-12-12 (price evolution)

> Changed on 2026-12-12 from an additive ±2¢ step: a fixed cent step made
> expensive instruments look frozen; real prices move in percentages.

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
1. **Percentage random walk (multiplicative step, no mean reversion).**
   (chosen) Each update moves the mid by a small random number of basis
   points, so every instrument moves by the same relative amount whatever its
   price. Still one line of model code.
2. **Additive random walk in cents.** Rejected (used until 2026-12-12): one
   fixed cent step is large for a $10 instrument and invisible for a $500 one.
3. **Percentage random walk with mean reversion.** Rejected: the pull toward
   the start price adds parameters to tune and explain; the spec needs no
   bounded band.
4. **Order-flow model.** Rejected: trades move the price; most realistic, but
   most code and tuning, and not required by the spec.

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
2. **Mid price:** `mid = mid × (1 + step_bps / 10,000)`, where `step_bps` is
   a uniform integer in `-2..=+2` (−0.02% to +0.02%), the same for every
   instrument. The mid is stored as an `i64` in millionths of a cent
   (micro-cents), so the tiny steps of cheap instruments accumulate instead
   of rounding to 0; the step is computed in integers
   (`mid × step_bps / 10,000`, truncated, under one micro-cent lost per
   step). Not chosen: rounding each step to whole cents (a $10 instrument
   would freeze) and stochastic rounding (noise that is harder to test). The
   bid, ask and trade price are built from the mid rounded to the nearest
   whole cent (halves up). The mid is clamped to at least `MIN_PRICE_CENTS = 1`
   cent. The model has no upper bound; a technical overflow guard caps the
   mid at `MAX_MID_CENTS = i32::MAX / 2` (about $10.7M), so
   `ask = bid + spread` always fits in the `Int32Array` transport. Both
   clamps work in micro-cents with saturating `i64` arithmetic and turn
   "prices stay positive and `bid < ask`" from a probability into a guarantee
   (CLAUDE.md Rust rule 6).
3. **Spread:** random, 1–10 basis points (0.01–0.1%) of the mid, at least
   1 cent. `bid = max(mid - spread / 2, 1)`, `ask = bid + spread`, so
   `0 < bid < ask` always holds.
4. **Book quantities:** bid and ask quantities each take a random step of
   up to ±100 from their previous values, clamped to `0..=5000`, so the
   imbalance changes smoothly. Why these numbers:
   - A cap is needed, or a random walk lets book quantities grow without
     bound.
   - 5,000 is several times the largest trade (a block of up to 1,000), so
     the book stays larger than any single trade. Trades do not consume the
     book (no order matching), so this keeps the numbers plausible side by
     side.
   - A step of ±100 is 2% of the cap: a full swing from 0 to 5,000 takes at
     least 50 updates of that instrument, so the imbalance drifts across
     −1..+1 instead of jumping, and the walk moves away from an end again
     instead of sticking to it.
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
- Every instrument moves by the same percentage per step. A cheap
  instrument's displayed price changes by 1¢ less often: at $10 one step is
  at most 0.2¢, so several steps add up before the rounded price moves.
- The walk drifts roughly as `1.41 bps × √steps` in log terms (σ ≈ 1.41 bps
  per step): about ±5% per hour per instrument at default settings
  (5 instruments, 200 updates/s). At the maximum rate (20,000 updates/s) the
  updates are shared between instruments: roughly ×/÷ 3 per hour with one
  instrument, ×/÷ 1.7 with 5 and ±18% with 50.
- Long runs at the maximum settings can therefore reach the bounds: with one
  instrument, the 1-cent floor or the overflow guard is a matter of tens of
  hours, so both clamps matter; prices stay positive and inside `i32` by
  construction.
- A symmetric percentage walk keeps its mean but its median drifts down by
  about σ²/2 per step (1 × 10⁻⁸): negligible at default settings, about
  halving the median per hour at the maximum rate with one instrument.
- The trade side is not a separate field: it is visible as
  `price == ask` (buyer-initiated) or `price == bid` (seller-initiated). The
  dashboard metrics do not need it.
- Not modeled, by design: mean reversion, price impact of trades, multiple
  book levels, volatility clustering.
- Every invariant is checked by GEN-xx tests over a long run with a fixed
  seed.
