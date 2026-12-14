# Test catalog

Human-readable description of every unit test in this project.
Kept in sync by `scripts/test-catalog.mjs` via the pre-commit hook in `.githooks/`.
`§` references point to [docs/requirements.md](docs/requirements.md). Quoted phrases in
`Requirement:` lines are from the original assignment brief, which that file restates.

## How it works

- Every test has a stable id: `MET-` metrics, `SET-` settings, `RUN-` run control
  (pause/resume, runId), `GEN-` Wasm generator, `APP-` app shell and routing, `UI-` shared components,
  formatting and page UI. New areas may add new prefixes.
- TypeScript: the id starts the test title: `it('[MET-01] computes the worked example', …)`.
- Rust: the id starts a doc comment above the test: `/// GEN-01: batch has the requested size`.
- Navigate code → catalog and catalog → code by searching for the id.
- After writing or updating an entry, mark it reviewed:
  `node scripts/test-catalog.mjs accept MET-01`
- The pre-commit hook blocks a commit when a test has no id, an id has no entry
  (or the other way round), `File:` is wrong, or a test changed since its entry was reviewed.

## Entry template

```markdown
## MET-01 — Short behavior name
File: [metrics.spec.ts](src/app/core/metrics.spec.ts)
Requirement: docs/requirements.md §… (quote or paraphrase)
Setup: inputs, fakes, seed, timers
Steps: what the test does
Expected: what must hold, with concrete values
Why it matters: the bug or requirement this guards
```

# Entries

## GEN-01 — One update is encoded as seven ints
File: [lib.rs](generator/src/lib.rs)
Requirement: CLAUDE.md "Architecture invariants": Wasm → Worker is a flat `Int32Array`, 7 ints per update (docs/requirements.md §3 lists the seven fields of an update).
Setup: none; reads the crate constant and the wasm-bindgen export natively.
Steps: read `UPDATE_STRIDE` and call `update_stride()`.
Expected: both equal 7.
Why it matters: the Worker decodes the buffer with `updateStride()`; if the Rust layout and the exported stride diverge, every field after the first update is misread.

## APP-01 — Opens the dashboard at the root URL
File: [app.spec.ts](src/app/app.spec.ts)
Requirement: docs/requirements.md §1–2 (two pages: a live market dashboard and producer settings); the dashboard is the start page.
Setup: TestBed with `provideRouter(routes)` (the real app routes, lazy components included) and a `FakeWorker` factory, because the real dashboard injects `ProducerService` and jsdom has no `Worker`; `RouterTestingHarness`.
Steps: create the harness at `/`.
Expected: the routed component's `h1` is "Dashboard"; the document title is "Dashboard | Findev".
Why it matters: guards the empty-path route and its lazy `loadComponent`; a broken import or path leaves the app blank at start.

## APP-02 — Opens the settings page at /settings
File: [app.spec.ts](src/app/app.spec.ts)
Requirement: docs/requirements.md §2 (settings page).
Setup: as APP-01.
Steps: create the harness at `/settings`.
Expected: `h1` is "Settings"; the document title is "Settings | Findev".
Why it matters: the settings page must be reachable by URL, including on reload (hosting falls back to `index.html`, ADR 0002).

## APP-03 — Redirects an unknown URL to the dashboard
File: [app.spec.ts](src/app/app.spec.ts)
Requirement: ADR 0002 Consequences ("A wildcard route still handles typos inside the app").
Setup: as APP-01.
Steps: create the harness at `/no-such-page`.
Expected: `Router.url` is `/` and `h1` is "Dashboard".
Why it matters: without the `**` route an unknown path throws NG04002 and shows an empty page.

## APP-04 — Renders nav links to the dashboard and the settings page
File: [app.spec.ts](src/app/app.spec.ts)
Requirement: docs/requirements.md §2 ("Navigating between pages …"): both pages must be reachable from the shell.
Setup: `App` component with a stub router config (`''` and `settings` → an empty component), so only the shell is tested.
Steps: create `App`, wait until stable, read the `nav a` elements.
Expected: exactly two links, in order: "Dashboard" → `href="/"`, "Settings" → `href="/settings"`.
Why it matters: both pages must be reachable from the shell with the right URLs. It cannot tell `routerLink` from a plain `href`; APP-06 covers in-app navigation.

## APP-05 — Marks only the link of the current page with aria-current
File: [app.spec.ts](src/app/app.spec.ts)
Requirement: docs/ai/angular-best-practices.md "Accessibility Requirements" (WCAG AA, ARIA attributes).
Setup: as APP-04.
Steps: create `App`; navigate to `/`, wait until stable, read `aria-current` of each nav link; then the same for `/settings`.
Expected: on `/`: `["page", null]`; on `/settings`: `[null, "page"]` (the Dashboard link uses an exact match on `/`, so it is not marked on `/settings`). Verified to fail when `ariaCurrentWhenActive` is removed from the Dashboard link.
Why it matters: screen readers announce the current page; without `exact` matching the `/` link would be marked on every page.

## APP-06 — Navigates in-app when a nav link is clicked
File: [app.spec.ts](src/app/app.spec.ts)
Requirement: docs/requirements.md §2 ("Navigating between pages must preserve the active run … must not create additional producers"); CLAUDE.md invariant "Navigation never creates, restarts or terminates it".
Setup: as APP-04 (stub routes, jsdom, which does not perform document navigation).
Steps: create `App`; click "Settings", wait until stable; click "Dashboard", wait until stable.
Expected: `Router.url` is `/settings` after the first click and `/` after the second.
Why it matters: only the Router can change the URL here, so the test fails when a link is a plain `href` (verified: it fails with `href="/settings"`). A plain link reloads the document in a browser, which would recreate the root `ProducerService` and its Worker.

## APP-07 — Starts the producer with the default settings at bootstrap, before any page asks for it
File: [app.spec.ts](src/app/app.spec.ts)
Requirement: docs/requirements.md §2 ("The application starts with the defaults"); ADR 0009 (eager start with `provideAppInitializer`).
Setup: TestBed with `appConfig.providers` and `PRODUCER_WORKER_FACTORY` replaced by a factory that records each `FakeWorker` it creates.
Steps: wait for `ApplicationInitStatus.donePromise`; do not inject `ProducerService` and render no page.
Expected: one Worker was created; it received exactly `apply` with runId 1 and `DEFAULT_SETTINGS`.
Why it matters: the run must start whatever page opens first, for example `/settings` from a direct link. Failed before the initializer was added.

## APP-08 — Keeps the single Worker and its run when navigating between pages
File: [app.spec.ts](src/app/app.spec.ts)
Requirement: docs/requirements.md §2 ("Navigating between pages must preserve the active run … must not create additional producers"); CLAUDE.md invariant "Navigation never creates, restarts or terminates it".
Setup: TestBed with `appConfig.providers` and `PRODUCER_WORKER_FACTORY` replaced by a factory that records each `FakeWorker` it creates.
Steps: `RouterTestingHarness` at `/`, then navigate to `/settings`, `/`, `/settings`.
Expected: one Worker; not terminated; it received only the first `apply` (no new run).
Why it matters: guards the "one producer per app" rule as the pages start to use the service. Failed before the initializer was added (no Worker at all); the pages do not inject the service yet.

## APP-09 — Keeps the paused state and the values of the run when navigating between pages
File: [app.spec.ts](src/app/app.spec.ts)
Requirement: docs/requirements.md §2 ("Navigating between pages must preserve the active run and its running/paused state").
Setup: as APP-07.
Steps: `RouterTestingHarness` at `/`; inject `ProducerService`; emit a run 1 snapshot (ALFA volume 40) and `status paused`; navigate to `/settings`, then `/`.
Expected: the injected service is the same instance; status `paused`; `rows()` equals the snapshot; the Worker received only the first `apply`.
Why it matters: the spec names the paused state explicitly; navigation must neither resume nor reset the run (added after spec review round 1). Passed on arrival (the root singleton already keeps the state).

## GEN-02 — SplitMix64 matches the published reference outputs
File: [rng.rs](generator/src/rng.rs)
Requirement: ADR 0004 (own SplitMix64 "with reference outputs to test against"); CLAUDE.md Rust rule 7 (deterministic, seeded PRNG).
Setup: `SplitMix64::new(1234567)`.
Steps: draw five `next_u64()` values.
Expected: 6457827717110365317, 3203168211198807973, 9817491932198370423, 4593380528125082431, 16408922859458223821 (Rosetta Code, "Pseudo-random numbers/Splitmix64", seed 1234567).
Why it matters: proves the constants, shifts and wrapping arithmetic are the published algorithm, not a look-alike; a typo in one constant changes every output.

## GEN-03 — below(n) always returns a value in 0..n
File: [rng.rs](generator/src/rng.rs)
Requirement: docs/requirements.md §3 (valid generated values depend on in-range draws: instrument index, steps, sizes).
Setup: seed 42; n in {1, 2, 3, 5, 7, 10, 100, 1000, 5001, u32::MAX}.
Steps: 10,000 draws of `below(n)` for each n.
Expected: every draw is `< n`.
Why it matters: an off-by-one in the multiply-shift mapping would produce an out-of-range instrument index or step.

## GEN-04 — below(0) returns 0 instead of panicking
File: [rng.rs](generator/src/rng.rs)
Requirement: CLAUDE.md Rust rule 3 (no panic in shipping code; a panic in Wasm is an opaque trap).
Setup: seed 42.
Steps: call `below(0)`.
Expected: returns 0.
Why it matters: `n.wrapping_neg() % n` divides by zero when n is 0; the guard keeps the function total.

## GEN-05 — below(n) hits every value with about equal frequency
File: [rng.rs](generator/src/rng.rs)
Requirement: ADR 0004 ("uniform" draws; `below` without modulo bias).
Setup: seed 7, n = 5.
Steps: 100,000 draws, count each value.
Expected: each of 0..=4 appears 19,400–20,600 times (expected 20,000, σ ≈ 126).
Why it matters: catches a mapping that never reaches a value or strongly favours some values (for example using the wrong half of the product).

## GEN-06 — uniform_i32 covers both ends of an inclusive range and nothing outside
File: [rng.rs](generator/src/rng.rs)
Requirement: ADR 0004 (price step uniform in `-2..=+2`).
Setup: seed 3.
Steps: 1,000 draws of `uniform_i32(-2, 2)`.
Expected: every value is in -2..=2, and all five values occur.
Why it matters: an exclusive upper bound would make the walk drift downward; a wrong offset would shift every step.

## GEN-07 — uniform_i32 with a reversed range returns the low bound
File: [rng.rs](generator/src/rng.rs)
Requirement: CLAUDE.md Rust rule 3 (no panic, total functions).
Setup: seed 3.
Steps: call `uniform_i32(5, 4)`.
Expected: returns 5.
Why it matters: documents the defined result for misuse instead of a wrapped span and a nonsense value.

## GEN-08 — There are 50 unique symbols of four uppercase letters
File: [symbols.rs](generator/src/symbols.rs)
Requirement: docs/requirements.md §1 (one row per instrument, identified by a symbol such as `ALFA`), §2 (instrument count up to 50).
Setup: none.
Steps: inspect `SYMBOLS`.
Expected: 50 entries, all distinct, each exactly four ASCII uppercase letters.
Why it matters: a duplicate would show two dashboard rows with the same name; fewer than 50 would leave an instrument without a symbol at the maximum count.

## GEN-09 — symbol(index) maps an instrument index to its ticker
File: [symbols.rs](generator/src/symbols.rs)
Requirement: ADR 0004 ("Wasm exposes the index → symbol mapping").
Setup: none.
Steps: call `symbol(0)`, `symbol(1)`, `symbol(49)`.
Expected: `Some("ALFA")`, `Some("BETA")`, `Some(SYMBOLS[49])`.
Why it matters: the Worker labels rows by index; the mapping must be stable and start at the spec's example `ALFA`.

## GEN-10 — symbol(index) returns None past the last instrument
File: [symbols.rs](generator/src/symbols.rs)
Requirement: CLAUDE.md Rust rule 3 (no panic; validate inputs).
Setup: none.
Steps: call `symbol(50)` and `symbol(usize::MAX)`.
Expected: `None` for both.
Why it matters: an out-of-range lookup must not trap the Wasm module.

## GEN-11 — A batch holds exactly size × 7 ints
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §3 ("return batches of the requested size"), §4 (requested batch sizes).
Setup: `Market::new(1, 5)`.
Steps: `next_batch(1)`, `next_batch(100)`, `next_batch(1000)` on the same market.
Expected: lengths 7, 700 and 7,000 (`size × UPDATE_STRIDE`), including both ends of the 1–1,000 range.
Why it matters: the Worker decodes `size` updates from the buffer; a short or long buffer misreads or drops trades.

## GEN-12 — Every update satisfies the spec's invariants over a long run
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §3 (positive prices, bid below ask, positive trade quantities, nonnegative book quantities, trade price from the bid or ask), §4 (valid generated values).
Setup: seeds 1, 42, 2026 × instrument counts 1, 5, 50.
Steps: for each pair: one `next_batch(1000)` decoded from the flat buffer, then 100,000 `next_update()` calls.
Expected: every update: `0 ≤ instrument < N`, `price > 0`, `0 < bid < ask`, `price == bid || price == ask`, `trade quantity ≥ 1`, `0 ≤ bid/ask quantity ≤ 5000`.
Why it matters: the core contract of the generator, checked through both the encoded buffer and the typed update, over 909,000 updates.

## GEN-13 — An instrument at the 1-cent floor keeps positive prices and bid < ask
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §3 (keep prices positive, bid below ask); ADR 0004 (1-cent floor on the high-precision mid).
Setup: one instrument with mid exactly 1 cent (1,000,000 micro-cents) and an empty book (`Market::with_instruments`), seed 5.
Steps: 100,000 updates.
Expected: every update valid (as GEN-12), the stored mid never below 1,000,000 micro-cents, and at least one update with bid 1 cent (the floor was actually exercised).
Why it matters: a percentage walk near the floor still has down-steps; the clamp must hold in the internal units, or prices could round to 0 or the bid could equal the ask.

## GEN-14 — The same seed produces identical output
File: [market.rs](generator/src/market.rs)
Requirement: CLAUDE.md Rust rule 7 (deterministic, seeded PRNG); ADR 0004 (tests pass a fixed seed).
Setup: two markets, seed 99, 5 instruments.
Steps: one `next_batch(1000)` each.
Expected: the buffers are equal.
Why it matters: tests rely on reproducible output; hidden global state or system time would break it.

## GEN-15 — Different seeds produce different output
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (the Worker passes a fresh seed per run).
Setup: markets with seeds 99 and 100, 5 instruments.
Steps: one `next_batch(1000)` each.
Expected: the buffers differ.
Why it matters: a seed that is ignored would replay the same market on every Apply.

## GEN-16 — State carries over between batches instead of resetting
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §3 ("retain per-instrument state between calls"; prices evolve from previous values).
Setup: two markets, seed 7, 5 instruments.
Steps: market A: two `next_batch(500)` calls, concatenated; market B: one `next_batch(1000)`.
Expected: the concatenation equals B's buffer and both markets end in the same instrument state.
Why it matters: if a call reset prices or the PRNG, the second half would differ from the continuous run.

## GEN-17 — Start prices are $10–$500 and book quantities 0–5000
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (start prices random per instrument, $10–$500, derived from the seed).
Setup: seeds 0..100, 50 instruments.
Steps: read `instruments()` right after `Market::new`; the mid is read rounded to cents (`mid_cents()`).
Expected: 50 instruments; every mid in 1,000..=50,000 cents; both book quantities in 0..=5000.
Why it matters: guards the start ranges, including the inclusive ends.

## GEN-18 — Start prices differ between instruments
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (random start price per instrument).
Setup: seed 11, 50 instruments.
Steps: compare every start mid (micro-cents) with instrument 0's.
Expected: at least one differs.
Why it matters: catches drawing one price for all instruments.

## GEN-20 — Book quantities move by at most the book step per update
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (book quantities take a small random step, so the imbalance changes smoothly).
Setup: seed 3, 5 instruments.
Steps: 100,000 updates; compare the updated instrument's bid and ask quantities before and after.
Expected: each changes by at most `BOOK_QUANTITY_STEP` (100), and the update carries the new stored quantities.
Why it matters: guards the smooth imbalance and that the emitted quantities are the instrument's state.

## GEN-21 — An update changes only the state of its own instrument
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §1/§3 (per-instrument state; isolation between instruments).
Setup: seed 8, 5 instruments.
Steps: 10,000 updates; compare every other instrument's state before and after.
Expected: all instruments except the updated one are unchanged.
Why it matters: a shared or misindexed state would leak one instrument's moves into another.

## GEN-22 — Every instrument index appears in a long run
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (uniform random instrument index `0..N-1`).
Setup: seed 4, 50 instruments.
Steps: 10,000 updates; mark each index seen.
Expected: all 50 indexes appear.
Why it matters: catches an off-by-one that never picks the last instrument.

## GEN-23 — About 5% of trades are ×10 block trades
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (size uniform 1–100; about 5% of trades are blocks of ×10).
Setup: seed 12, 5 instruments.
Steps: 200,000 updates.
Expected: every quantity is 1..=100 or a multiple of 10 in 10..=1000; quantities above 100 are 4.0–5.0% (expected 4.5% = 5% × 90%).
Why it matters: guards the size distribution that feeds volume and VWAP.

## GEN-24 — A book fully on the bid side gives a 75% chance of a trade at the ask
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (P(trade at ask) = 50% + 25% × imbalance, in integer per-mille).
Setup: none.
Steps: `trade_at_ask_per_mille(5000, 0)`.
Expected: 750.
Why it matters: imbalance +1 must give the upper end of the tilt.

## GEN-25 — A book fully on the ask side gives a 25% chance of a trade at the ask
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (as GEN-24).
Setup: none.
Steps: `trade_at_ask_per_mille(0, 5000)`.
Expected: 250.
Why it matters: imbalance -1 must give the lower end; a sign error would swap GEN-24 and GEN-25.

## GEN-26 — An empty book gives a fair coin
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (both quantities 0 → fair coin); docs/requirements.md §1 (zero denominator).
Setup: none.
Steps: `trade_at_ask_per_mille(0, 0)`.
Expected: 500.
Why it matters: the imbalance has a zero denominator here; it must not divide by zero.

## GEN-27 — The spec's book (600 bid, 400 ask, imbalance 0.20) gives 55%
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §1 worked example (bid quantity 600, ask quantity 400, imbalance 0.20); ADR 0004.
Setup: none.
Steps: `trade_at_ask_per_mille(600, 400)`.
Expected: 550 (500 + 250 × 0.20).
Why it matters: ties the tilt to the dashboard's imbalance formula with the spec's own numbers.

## GEN-28 — With the book fully on the bid side about 75% of trades hit the ask
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (trade side drawn with the tilted probability).
Setup: SplitMix64 seed 21.
Steps: 100,000 calls of `trade_at_ask(rng, 5000, 0)`.
Expected: 74,000–76,000 return true (expected 75,000, σ ≈ 137).
Why it matters: proves the coin actually uses the per-mille value and the right comparison direction.

## GEN-29 — With an empty book about 50% of trades hit the ask
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (both quantities 0 → fair coin).
Setup: SplitMix64 seed 21.
Steps: 100,000 calls of `trade_at_ask(rng, 0, 0)`.
Expected: 49,000–51,000 return true (expected 50,000, σ ≈ 158).
Why it matters: the fair case must not lean to either side.

## GEN-30 — Instrument count 0 is rejected
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §2 (instrument count 1–50); ADR 0004 (validated, an error, never a panic); CLAUDE.md Rust rules 3–4.
Setup: none.
Steps: `Market::new(1, 0)`.
Expected: `Err(GeneratorError::InstrumentCount(0))`.
Why it matters: an empty market cannot produce updates; it must fail with a typed error at creation.

## GEN-31 — Instrument count 51 is rejected
File: [market.rs](generator/src/market.rs)
Requirement: as GEN-30; there are only 50 symbols.
Setup: none.
Steps: `Market::new(1, 51)`.
Expected: `Err(GeneratorError::InstrumentCount(51))`.
Why it matters: one past the maximum would create an instrument without a symbol.

## GEN-32 — Batch size 0 is rejected
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §2 (updates per batch 1–1,000); ADR 0004.
Setup: `Market::new(1, 5)`.
Steps: `next_batch(0)`.
Expected: `Err(GeneratorError::BatchSize(0))`.
Why it matters: guards the lower bound of the batch size.

## GEN-33 — Batch size 1001 is rejected
File: [market.rs](generator/src/market.rs)
Requirement: as GEN-32.
Setup: `Market::new(1, 5)`.
Steps: `next_batch(1001)`.
Expected: `Err(GeneratorError::BatchSize(1001))`.
Why it matters: guards the upper bound; GEN-11 covers 1000 as valid.

## GEN-34 — Errors explain the allowed range and the rejected value
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §3 ("Show meaningful initialization errors").
Setup: none.
Steps: format `InstrumentCount(0)` and `BatchSize(1001)` with `to_string()`.
Expected: "instrument count must be between 1 and 50, got 0" and "batch size must be between 1 and 1000, got 1001".
Why it matters: the message reaches the UI through `JsError`; it must say what was wrong.

## GEN-35 — The maximum instrument count equals the number of symbols
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (50 fictional tickers; instrument count 1–50).
Setup: none.
Steps: compare `MAX_INSTRUMENTS` with `SYMBOLS.len()`.
Expected: equal (50).
Why it matters: if they diverge, an instrument could have no symbol, or symbols would be unreachable.

## GEN-36 — A mid at the overflow guard keeps bid < ask without overflow
File: [market.rs](generator/src/market.rs)
Requirement: CLAUDE.md Rust rule 6 (checked or saturating arithmetic where overflow is possible); docs/requirements.md §3 (bid below ask).
Setup: one instrument with mid `MAX_MID_CENTS` (i32::MAX / 2, stored in micro-cents), seed 6.
Steps: 10,000 updates.
Expected: every update valid (as GEN-12) and the rounded mid never exceeds `MAX_MID_CENTS`.
Why it matters: the percentage walk has no model bound and can grow by about ×3 per hour at the maximum rate with one instrument; without the guard, `ask = bid + spread` could overflow i32 and break bid < ask.

## GEN-37 — An update is encoded in the UPDATE_STRIDE field order
File: [market.rs](generator/src/market.rs)
Requirement: CLAUDE.md "Architecture invariants" (flat Int32Array, 7 ints per update); `UPDATE_STRIDE` docs.
Setup: an `Update` with the spec's example values (instrument 1, price 10200, quantity 30, bid 10196, ask 10200, quantities 600/400).
Steps: `to_ints()`.
Expected: `[1, 10200, 30, 10196, 10200, 600, 400]`.
Why it matters: the Worker reads fields by position; a swapped pair would show the bid as the price, for example.

## GEN-38 — A market without instruments returns an error instead of panicking
File: [market.rs](generator/src/market.rs)
Requirement: CLAUDE.md Rust rule 3 (no panic in shipping code; a panic in Wasm is an opaque trap) and rule 4 (typed errors, the right reason).
Setup: `Market::with_instruments(1, [])` (a state `Market::new` never creates).
Steps: `next_update()`, then `next_batch(1)`.
Expected: `Err(GeneratorError::NoInstruments)` from both.
Why it matters: the random index is drawn from the instrument count; with no instruments the code must return its own typed error, not index out of bounds, and not a misleading "instrument count" message.

## GEN-39 — The exported producer returns batches of the requested size
File: [lib.rs](generator/src/lib.rs)
Requirement: docs/requirements.md §3 (return batches of the requested size), §4 (requested batch sizes).
Setup: `Producer::new(1, 5)`, called natively (the success path creates no `JsError`).
Steps: `next_batch(100)` (`nextBatch` in JavaScript).
Expected: 700 ints (`100 × UPDATE_STRIDE`).
Why it matters: the Worker calls this method, not the inner model; it must forward the size unchanged.

## GEN-40 — The exported producer gives the same output as the market model with the same seed
File: [lib.rs](generator/src/lib.rs)
Requirement: CLAUDE.md Rust rule 5 (thin wasm-bindgen layer over plain Rust tested natively); ADR 0004 (seed from the Worker).
Setup: `Producer::new(77, 5)` and `Market::new(77, 5)`.
Steps: `next_batch(1000)` on both.
Expected: equal buffers.
Why it matters: proves the boundary only widens the u32 seed and adds nothing, so every model test (GEN-11–GEN-38, GEN-42–GEN-44, GEN-46–GEN-50) applies to what JavaScript receives.

## GEN-41 — The exported producer lists the symbols of its instruments in index order
File: [lib.rs](generator/src/lib.rs)
Requirement: ADR 0004 (Wasm exposes the index → symbol mapping); docs/requirements.md §1 (rows identified by symbol).
Setup: `Producer::new(1, 3)`.
Steps: call `symbols()`.
Expected: `["ALFA", "BETA", SYMBOLS[2]]`: exactly three, in index order.
Why it matters: the Worker labels instrument index `i` with `symbols()[i]`; extra or reordered symbols would mislabel rows.

## GEN-42 — Internal errors have readable messages
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §3 ("Show meaningful initialization errors"); CLAUDE.md Rust rule 4 (typed errors).
Setup: none.
Steps: format `NoInstruments` and `ValueOverflow` with `to_string()`.
Expected: "the market has no instruments" and "a generated value does not fit in 32 bits".
Why it matters: every error reaches JavaScript as a `JsError` message; even the guarded, unreachable cases must state their own reason.

## GEN-43 — The emitted bid and ask bracket the instrument's evolving mid
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §3 ("Prices should evolve from previous values rather than being completely unrelated on every update"); ADR 0004 (bid and ask placed around the mid).
Setup: seed 9, 5 instruments.
Steps: 100,000 updates; after each, read the updated instrument's mid rounded to cents (`mid_cents()`).
Expected: `bid ≤ mid ≤ ask` for every emitted update. Verified to fail when the bid/ask are computed from a fresh random price instead of the mid.
Why it matters: GEN-46 shows the stored mid evolves; this ties the emitted prices to that mid, so the prices the dashboard sees evolve too.

## GEN-44 — The spread is 1–10 basis points of the mid, at least 1 cent
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 Decision 3 (spread 1–10 bps of the mid, at least 1 cent).
Setup: `Market::with_instruments`, seed 10: one instrument at $10 (mid 1,000 cents, where 1–9 bps round below 1 cent) and one at $5,000 (mid 500,000 cents, spread 50–500 cents).
Steps: 100,000 updates; compare `ask - bid` with the updated instrument's mid rounded to cents.
Expected: the spread equals `max(1, mid × bps / 10,000)` for some bps in 1..=10. Verified to fail with a spread that ignores the mid.
Why it matters: guards the spread formula and its 1-cent minimum, which keeps `bid < ask` for cheap instruments.

## GEN-46 — Each update moves the mid by a whole number of basis points in -2..=+2
File: [market.rs](generator/src/market.rs)
Requirement: docs/requirements.md §3 (prices evolve from previous values); ADR 0004 Decision 2 (`mid × (1 + step_bps / 10,000)`, step_bps uniform in -2..=+2, integer math).
Setup: seed 3, 5 instruments.
Steps: 100,000 updates; for the updated instrument compare the stored mid (micro-cents) before and after.
Expected: `new == old + old × bps / 10,000` (integer division) for some bps in -2..=2. Failed under the old additive ±2-cent step.
Why it matters: pins the percentage step exactly, including its size bound and the integer truncation; replaces the retired GEN-19.

## GEN-47 — A cheap instrument keeps moving because sub-cent steps accumulate
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 Decision 2 (high-precision mid in micro-cents; no per-step rounding to cents).
Setup: one instrument at $10 (1,000 cents), empty book, seed 13.
Steps: 20,000 updates; collect the mid rounded to cents after each.
Expected: at least 5 distinct rounded values. Verified to fail (only `{1000}` seen) when each step is rounded to a whole cent.
Why it matters: at $10 one step is at most 0.2 cents; without the high-precision mid every step would round to 0 and the instrument would freeze.

## GEN-48 — The mid is rounded to the nearest cent for output, halves up
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 Decision 2 (output works from the mid rounded to the nearest whole cent); docs/requirements.md §3 (integer cents).
Setup: instruments with mid 1,499,999, 1,500,000 and 2,000,000 micro-cents.
Steps: call `mid_cents()` on each.
Expected: `Ok(1)`, `Ok(2)`, `Ok(2)`.
Why it matters: truncation instead of rounding would bias every emitted price down by up to a cent.

## GEN-49 — An expensive instrument can move by more than 2 cents in one update
File: [market.rs](generator/src/market.rs)
Requirement: ADR 0004 (changed on 2026-12-12: a fixed cent step made expensive instruments look frozen; prices move in percent).
Setup: one instrument at $5,000 (500,000 cents), empty book, seed 14.
Steps: 1,000 updates; track the largest change of the rounded mid between consecutive updates.
Expected: the largest move is 99–101 cents (2 bps of about $5,000 is 100 cents; drift and rounding allow ±1). Failed under the old additive step (largest 2).
Why it matters: guards the reason for the change; the step must scale with the price.

## GEN-50 — A mid too large for the 32-bit transport is reported as ValueOverflow
File: [market.rs](generator/src/market.rs)
Requirement: CLAUDE.md Rust rules 3, 4 and 6 (no panic, typed errors, checked conversions).
Setup: an instrument with mid `i64::MAX` micro-cents (a state the clamp never allows).
Steps: call `mid_cents()`.
Expected: `Err(GeneratorError::ValueOverflow)`.
Why it matters: the rounding helper converts i64 to i32; the error path must be typed, not a wrap or a panic.

## GEN-45 — At the maximum instrument count every instrument has a symbol
File: [lib.rs](generator/src/lib.rs)
Requirement: docs/requirements.md §1 (every row identified by a symbol), §2 (instrument count up to 50); ADR 0004 (index → symbol mapping).
Setup: `Producer::new(1, MAX_INSTRUMENTS)` (50 instruments).
Steps: call `symbols()`.
Expected: equals `SYMBOLS`: 50 entries, in index order. Verified to fail when `symbols()` drops the last symbol.
Why it matters: `symbols()` skips indexes without a symbol; if the instrument count and the symbol list drifted apart, the Worker would get fewer labels than instrument indexes. GEN-41 checks only 3.

## MET-01 — Computes the worked example from the spec
File: [metrics-aggregator.spec.ts](src/app/core/metrics/metrics-aggregator.spec.ts)
Requirement: docs/requirements.md §1 "Worked example" and §4 ("the worked example"); CLAUDE.md "Tests come from the spec" (the example is a test verbatim).
Setup: `MetricsAggregator(['ALFA'])`; one batch built with the `market-update.ts` offsets.
Steps: apply one batch of two updates for instrument 0: 10 @ 10000 (bid 9996 / ask 10000), then 30 @ 10200 with bid 10196 / ask 10200, bid quantity 600, ask quantity 400; take a snapshot.
Expected: exactly one row `{ symbol: 'ALFA', lastPriceCents: 10200, spreadCents: 4, volume: 40, vwapCents: 10150, imbalance: 0.2 }` (exact equality: $102, $0.04, 40 units, $101.50, 0.20).
Why it matters: the one end-to-end check of all five formulas against the numbers the interviewers wrote down; also proves the field offsets are read in the generator's order.

## MET-02 — Shows unavailable values and zero volume before any data
File: [metrics-aggregator.spec.ts](src/app/core/metrics/metrics-aggregator.spec.ts)
Requirement: docs/requirements.md §1 ("Before any data arrives, show unavailable values and zero volume").
Setup: `MetricsAggregator(['ALFA', 'BETA'])`, no batch applied.
Steps: take a snapshot.
Expected: two rows in index order, `ALFA` then `BETA`, each with `lastPriceCents`, `spreadCents`, `vwapCents`, `imbalance` all `null` and `volume` 0.
Why it matters: a fresh run (start or Apply) must render `—` and 0, not `0`, `NaN` or a stale value; the VWAP denominator is 0 here, so this also covers the zero-volume case.

## MET-03 — Shows an unavailable imbalance when both book quantities are zero
File: [metrics-aggregator.spec.ts](src/app/core/metrics/metrics-aggregator.spec.ts)
Requirement: docs/requirements.md §1 ("Show an unavailable value when a formula's denominator is zero"), §4 ("zero denominators").
Setup: `MetricsAggregator(['ALFA'])`.
Steps: apply one update with bid 9998 / ask 10000 and bid and ask quantity 0; take a snapshot.
Expected: `imbalance` is `null`, while the same row has `spreadCents` 2 and `lastPriceCents` 10000. Verified to fail when an empty book gives 0 instead of `null`.
Why it matters: the spec only requires book quantities to be nonnegative (§3), so `(0 − 0) / 0` can happen; it must show `—`, not `NaN` or a fake balanced 0.

## MET-04 — Keeps the metrics of each instrument separate
File: [metrics-aggregator.spec.ts](src/app/core/metrics/metrics-aggregator.spec.ts)
Requirement: docs/requirements.md §4 ("isolation between instruments"), §2 ("An instrument may appear more than once in a batch").
Setup: `MetricsAggregator(['ALFA', 'BETA', 'GAMA'])`.
Steps: one batch, interleaved: ALFA 2 @ 1000, GAMA 7 @ 5000 (bid 4990 / ask 5000), ALFA 1 @ 1001 (book 30 / 10).
Expected: ALFA: last 1001, volume 3, VWAP ≈ 1000.333 (9 decimals), imbalance 0.5. BETA: untouched (all `null`, volume 0). GAMA: last 5000, spread 10, volume 7, VWAP 5000, imbalance 0. Verified to fail when every update goes to instrument 0.
Why it matters: guards the instrument index → state lookup; a mix-up would show one instrument's trades in another's row.

## MET-05 — Takes spread and imbalance from the latest update and never counts book quantities as volume
File: [metrics-aggregator.spec.ts](src/app/core/metrics/metrics-aggregator.spec.ts)
Requirement: docs/requirements.md §1 (imbalance "using the latest available buying and selling quantities"; "available bid/ask quantities do not contribute to trading volume").
Setup: `MetricsAggregator(['ALFA'])`.
Steps: one batch with two updates: qty 2, bid 9990 / ask 10010, book 5000 / 0; then qty 3, bid 10000 / ask 10002, book 300 / 100.
Expected: spread 2, imbalance 0.5, volume 5. Verified to fail when book quantities are added to volume, when they accumulate instead of being overwritten, and when the first quote is kept.
Why it matters: spread and imbalance are point-in-time values, volume is cumulative; mixing the two kinds is the easiest metric bug to make.

## MET-06 — Accumulates volume and VWAP over several batches
File: [metrics-aggregator.spec.ts](src/app/core/metrics/metrics-aggregator.spec.ts)
Requirement: docs/requirements.md §1 (cumulative volume and VWAP "since the current run started", "not rolling time windows"), §3 ("every generated trade must contribute to volume and VWAP").
Setup: `MetricsAggregator(['ALFA'])`.
Steps: three batches of one trade each: 1 @ 100, 2 @ 200, 3 @ 300.
Expected: volume 6, VWAP ≈ 233.333 (1400 / 6, 9 decimals), last price 300. Verified to fail when sums reset at each batch.
Why it matters: the Worker applies many batches between snapshots; totals must carry across batches, not describe only the latest one.

## MET-07 — Keeps volume and VWAP exact when the sums exceed the int32 range
File: [metrics-aggregator.spec.ts](src/app/core/metrics/metrics-aggregator.spec.ts)
Requirement: docs/requirements.md §3 (integer cents; round only for display); ADR 0005 (`number` sums are exact up to 2^53).
Setup: `MetricsAggregator(['ALFA'])`; a batch of 1000 trades of quantity 1000, prices alternating 1,000,000,001 and 999,999,999 cents.
Steps: apply the batch 3 times.
Expected: volume exactly 3,000,000 and VWAP exactly 1,000,000,000 (`toBe`); the notional reaches 3×10^15, far beyond int32. Verified to fail when the notional is truncated to int32.
Why it matters: guards against storing sums in an `Int32Array` or with `| 0`, which would silently wrap long runs into wrong VWAPs.

## MET-08 — Rejects a batch whose length is not a multiple of the stride and changes nothing
File: [metrics-aggregator.spec.ts](src/app/core/metrics/metrics-aggregator.spec.ts)
Requirement: ADR 0005 "Input validation" (a bad batch throws and changes nothing); CLAUDE.md "Architecture invariants" (Wasm → Worker: 7 ints per update).
Setup: `MetricsAggregator(['ALFA'])` after one valid trade (5 @ 10000); snapshot kept as `before`.
Steps: apply a 13-int batch: one valid update (1 @ 20000) followed by 6 extra ints.
Expected: throws `Batch length 13 is not a multiple of 7 ints per update`; the snapshot still equals `before` (the valid first update was not applied). Verified to fail when validation runs after the updates are applied.
Why it matters: a length mismatch means the Rust and TypeScript layouts disagree; half-applying such a batch would corrupt totals silently.

## MET-09 — Rejects an instrument index past the last instrument and applies none of the batch
File: [metrics-aggregator.spec.ts](src/app/core/metrics/metrics-aggregator.spec.ts)
Requirement: ADR 0005 "Input validation" (every instrument index in range, checked before anything is applied).
Setup: `MetricsAggregator(['ALFA', 'BETA'])` after one valid BETA trade; snapshot kept as `before`.
Steps: apply a batch of three updates: valid ALFA, valid BETA, then instrument index 2.
Expected: throws `Update 2 has instrument index 2; expected 0..1`; the snapshot still equals `before`, so the two valid updates before the bad one were not applied either. Verified to fail when validation runs after the updates are applied.
Why it matters: an index from a stale or mismatched instrument count (for example, after Apply changes the count) must surface as an error, not crash halfway or write into another instrument.

## MET-10 — Rejects a negative instrument index
File: [metrics-aggregator.spec.ts](src/app/core/metrics/metrics-aggregator.spec.ts)
Requirement: ADR 0005 "Input validation".
Setup: `MetricsAggregator(['ALFA'])`, no data.
Steps: apply one update with instrument index -1.
Expected: throws `Update 0 has instrument index -1; expected 0..0`; the snapshot is still the empty row (all `null`, volume 0).
Why it matters: an `Int32Array` can hold negative values; the lower bound needs its own check, since `state[-1]` is `undefined` and would crash with an unhelpful message.

## MET-11 — Gives an imbalance of -1 or +1 when one side of the book is empty
File: [metrics-aggregator.spec.ts](src/app/core/metrics/metrics-aggregator.spec.ts)
Requirement: docs/requirements.md §1 (imbalance formula; "imbalance as a value between −1 and +1"); §3 (book quantities nonnegative, so one side may be 0).
Setup: `MetricsAggregator(['ALFA', 'BETA'])`.
Steps: one batch: ALFA with bid quantity 0 / ask quantity 250, BETA with 250 / 0; take a snapshot.
Expected: ALFA imbalance exactly -1, BETA exactly +1. Verified to fail when the imbalance is unavailable as soon as either side is 0.
Why it matters: only both sides at zero is a zero denominator (MET-03); a one-sided book is a valid extreme and must show the range ends, not `—`.

## RUN-01 — Apply posts a running status and an empty snapshot for the new run at once
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: docs/requirements.md §1 ("Before any data arrives, show unavailable values and zero volume"; basic producer status); §2 (Apply clears the previous run's values and totals).
Setup: `RunController` with a `FakeGenerator` (no randomness: every update is 1 unit at $100), fake timers, seeds counting from 42.
Steps: apply run 1 with the defaults (5 instruments, 100 updates, 500 ms); no time passes.
Expected: exactly two messages: `status running` for run 1, then a run-1 snapshot of five rows (ALFA…EPSI) with every value `null` and volume 0, `droppedBatches` 0 and `lastBatchError` `null`.
Why it matters: the UI clears and shows the new run immediately instead of waiting one interval with the old numbers on screen.

## RUN-02 — Generates one batch of the requested size per interval and counts every trade
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: docs/requirements.md §2 (updates per batch; batch interval); §3 ("every generated trade must contribute to volume and VWAP").
Setup: as RUN-01, defaults.
Steps: apply; advance 499 ms, then 1 ms, then 1000 ms.
Expected: no batch at 499 ms; one batch of 100 at 500 ms; three batches of 100 at 1500 ms; total volume in the last snapshot is 300.
Why it matters: guards the batch size, the interval, the first-batch timing (one interval after Apply) and that no batch is lost between the generator and the metrics.

## RUN-03 — Posts at most one snapshot per 100 ms at the fastest rate and still delivers the latest totals
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0001 (snapshot after a batch, at most one per `SNAPSHOT_MIN_INTERVAL_MS = 100`); docs/requirements.md §3 (keep the interface usable as the generation rate increases).
Setup: as RUN-01; 5 instruments, 1000 updates per batch, 50 ms interval (the maximum rate).
Steps: apply; advance 1000 ms; record the trades generated so far; advance 100 ms more.
Expected: `SNAPSHOT_MIN_INTERVAL_MS` is 100; 20 batches ran but only 10 snapshots were posted after the initial one; after another 100 ms the last snapshot's volume covers at least every trade recorded before. Verified to fail when every batch posts a snapshot.
Why it matters: the main-thread message rate must not grow with the generation rate, yet a throttled batch must still reach the screen (trailing snapshot).

## RUN-04 — Pause stops generation and posts the final totals
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: docs/requirements.md §1 ("Pausing stops generation"); ADR 0001 (the snapshot after the last batch before a pause must still be sent).
Setup: as RUN-03 (1000 updates, 50 ms).
Steps: apply; advance 150 ms (3 batches; the third one's snapshot is throttled); pause; advance 10 s.
Expected: still 3 batches; the last two messages are a run-1 snapshot and `status paused`; the snapshot's volume is 3000; nothing is posted while paused. Verified to fail when pause does not post a snapshot.
Why it matters: without the final snapshot the paused screen would show totals that miss the last batch.

## RUN-05 — Resume keeps the totals and generates nothing for the paused interval
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: docs/requirements.md §1 ("resuming preserves current values and totals without generating data for the paused interval").
Setup: as RUN-01, defaults.
Steps: apply; advance 1000 ms (2 batches); pause; advance 60 s; resume; advance 500 ms.
Expected: resume posts `status running` for run 1; still one generator (no new run); exactly 3 batches in total; volume 300. Verified to fail when resume generates a batch immediately.
Why it matters: the paused minute must not be "caught up", and resume must not reset the run.

## RUN-06 — Apply starts a new run from zero with the new settings and frees the previous generator
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: docs/requirements.md §2 (Apply starts a new run with the new settings and clears values and totals); CLAUDE.md "Architecture invariants" (`generator.free()` when a run is replaced).
Setup: as RUN-01.
Steps: apply run 1 with defaults; advance 1000 ms; apply run 2 with 2 instruments, 10 updates, 50 ms; advance 100 ms.
Expected: the first generator is freed; the latest snapshot has two empty rows (ALFA, BETA, volume 0); the old generator stays at 2 batches; the new one produced two batches of 10. Verified to fail when `free()` is not called.
Why it matters: guards the reset and the Wasm memory leak on every Apply.

## RUN-07 — Apply while paused starts generating the new run
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: docs/requirements.md §2 (Apply "also starts generation when the previous run was paused").
Setup: as RUN-01, defaults.
Steps: apply run 1; pause; apply run 2; advance 500 ms.
Expected: `status running` for run 2 was posted; the run-2 generator produced one batch of 100.
Why it matters: a paused state must not leak into the next run.

## RUN-08 — Sends nothing tagged with the previous runId after apply
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: docs/requirements.md §2 ("Results from a previous run must not overwrite the new run's state"); CLAUDE.md "Architecture invariants" (every message carries a `runId`).
Setup: as RUN-03 (1000 updates, 50 ms).
Steps: apply run 1; advance 150 ms, which leaves a throttled run-1 snapshot pending; apply run 2 with defaults; advance 2 s.
Expected: messages are posted after the second apply, and every one carries runId 2. Verified to fail when the pending snapshot timer is not cancelled and posts the run it was scheduled for.
Why it matters: the main thread also drops stale messages, but the Worker should not produce them in the first place.

## RUN-09 — Creates each run generator with a fresh seed and the requested instrument count
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: docs/requirements.md §2 (instrument count); CLAUDE.md "Rust" rule 7 (seeded PRNG passed in).
Setup: as RUN-01; the seed source returns 42, 43, ….
Steps: apply run 1 with 5 instruments; apply run 2 with 3 instruments.
Expected: the generator factory got `{seed: 42, instrumentCount: 5}`, then `{seed: 43, instrumentCount: 3}`.
Why it matters: each Apply must get a new seed from the injected source (fixed in tests) and the requested instrument count.

## RUN-10 — Runs commands that arrive while the generator loads, in order, once it is loaded
File: [producer-host.spec.ts](src/app/core/producer/producer-host.spec.ts)
Requirement: docs/requirements.md §2 ("The application starts with the defaults": the first Apply is sent at startup, before the Wasm is ready); §3 (load the Wasm producer in a Web Worker).
Setup: `ProducerHost` whose `loadGenerator` returns a promise the test resolves by hand; a stub generator for 2 instruments; fake timers.
Steps: send `apply` (run 1) and `pause` (run 1) before loading finishes; check nothing was posted; resolve the load; await both commands.
Expected: messages in this order: `status running`, `snapshot`, `snapshot` (final, from pause), `status paused`, all for run 1.
Why it matters: commands sent while the Wasm downloads must neither be lost nor reordered.

## RUN-11 — Answers every command with an init error when the generator fails to load
File: [producer-host.spec.ts](src/app/core/producer/producer-host.spec.ts)
Requirement: docs/requirements.md §3 ("Show meaningful initialization errors").
Setup: as RUN-10; the load rejects with `Error('404 Not Found')`.
Steps: send `apply` for run 1, then for run 2, awaiting each.
Expected: two `error` messages with phase `init`, runIds 1 and 2, message `Failed to load the market data generator: 404 Not Found`.
Why it matters: a failed Wasm load must reach the UI as a readable error for the current run, not as a silent hang or an unhandled rejection.

## RUN-12 — Rejects a Wasm module whose update stride differs from the app layout
File: [wasm-generator.spec.ts](src/app/core/producer/wasm-generator.spec.ts)
Requirement: ADR 0005 "Consequences" (the layout is defined twice; a mismatch must not take the app down); CLAUDE.md "Architecture invariants" (7 ints per update).
Setup: none.
Steps: call `checkUpdateStride(UPDATE_STRIDE)` and `checkUpdateStride(8)`.
Expected: the first does not throw; the second throws `The generator writes 8 ints per update but the app reads 7; rebuild the Wasm module`.
Why it matters: a stale or mismatched Wasm build would make the Worker misread every field; it is caught once at load and reported as an init error (via RUN-11).

## RUN-13 — Loads the compiled Wasm module, whose stride matches the app layout
File: [wasm-generator.spec.ts](src/app/core/producer/wasm-generator.spec.ts)
Requirement: docs/requirements.md §3 (randomness and price generation actually run in Wasm); §4 (generator tests may execute the compiled Wasm module); ADR 0005 (CI test comparing `updateStride()` with `UPDATE_STRIDE`).
Setup: the real `generator/pkg/generator_bg.wasm`, built by `bun run test`, read from disk.
Steps: `loadWasmGenerator(bytes)` (runs the same stride check as the Worker); create a producer for 3 instruments; take a batch of 10; free it.
Expected: loading resolves (so the compiled `updateStride()` equals `UPDATE_STRIDE`); 3 symbols; the batch has 70 ints.
Why it matters: the only test that runs the shipped Wasm through the TypeScript loader; it fails in CI when Rust and TypeScript layouts drift apart or the glue API changes.

## RUN-14 — Drops a batch the generator fails to produce, reports it and keeps generating
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0008 (a failed batch is dropped, counted and reported without stopping the run).
Setup: as RUN-01, defaults; the fake's script makes the 2nd `nextBatch` throw `batch size must be between 1 and 1000, got 0`.
Steps: apply; advance 1000 ms (2 batches); check the snapshot; advance 500 ms.
Expected: the latest snapshot has `droppedBatches` 1 and that error text; a 3rd batch runs; total volume 200 (batches 1 and 3); no `error` message.
Why it matters: one bad batch must not freeze the dashboard, but must not go unnoticed either.

## RUN-15 — Drops a batch the metrics reject without changing the totals
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0005 (a bad batch throws and changes nothing); ADR 0008 (it is dropped and reported).
Setup: as RUN-01; the fake's 2nd batch has instrument index 5 in its last update (5 instruments).
Steps: apply; advance 1000 ms.
Expected: total volume 100 (none of the bad batch's 99 valid updates counted); snapshot has `droppedBatches` 1 and `lastBatchError` `Update 99 has instrument index 5; expected 0..4`.
Why it matters: a layout mismatch between Rust and TypeScript is caught per batch and never half-applied.

## RUN-16 — Keeps the run going when a good batch interrupts a series of failures
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0008 (only `MAX_CONSECUTIVE_FAILED_BATCHES` failures *in a row* stop a run).
Setup: as RUN-01; script: 9 failures, 1 success, 9 failures, then successes.
Steps: apply; advance 20 intervals (10 s).
Expected: no `error` message; `droppedBatches` 18; total volume 200. Verified to fail when a successful batch does not reset the consecutive count.
Why it matters: occasional failures over a long run must not add up to a stop.

## RUN-17 — Stops the run with an error after 10 failed batches in a row; apply starts a fresh run
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0008 (stop after 10 consecutive failures; Apply starts a clean run); CLAUDE.md "Architecture invariants" (`generator.free()` when a run ends).
Setup: as RUN-01; script: 1 success, then 10 failures.
Steps: apply; advance 11 intervals; resume and advance 5 s; apply run 2 and advance one interval.
Expected: `MAX_CONSECUTIVE_FAILED_BATCHES` is 10; the last two messages are a run-1 snapshot with `droppedBatches` 10 and an `error` (phase `run`) `Generation stopped after 10 failed batches in a row. Last error: batch size must be between 1 and 1000, got 0`; volume 100; the generator is freed; resume posts nothing and generates nothing; run 2 posts a snapshot with `droppedBatches` 0 and volume 100. Verified to fail when the limit check is off by one.
Why it matters: a deterministic bug would fail every batch forever; the run must stop visibly instead of pretending to work.

## RUN-18 — Stops at once when the Wasm traps and answers every later command with that error
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0008 (a trap leaves the Wasm instance in an unknown state; it is final); docs/requirements.md §3 (meaningful errors).
Setup: as RUN-01; the fake's 2nd batch throws `WebAssembly.RuntimeError('unreachable')`.
Steps: apply; advance 1000 ms; apply run 2; advance 5 s.
Expected: the last message after the trap is `error` (phase `fatal`, run 1) `The generator crashed and cannot continue: unreachable`; volume 100; run 2 creates no generator and gets the same error (phase `fatal`) with runId 2; no more batches. Verified to fail when a trap is treated as an ordinary failed batch; failed with phase `run` before the `fatal` phase was added (2026-12-13).
Why it matters: retrying on a trapped module could produce garbage; the user gets a clear, final message instead, and phase `fatal` lets the UI say that only a reload helps (UI-35).

## RUN-27 — Stops the previous run and reports the error when the generator rejects the settings
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: docs/requirements.md §2 (Apply clears the previous run; results from a previous run must not overwrite the new run's state); ADR 0008 (rejected settings stop the previous run).
Setup: as RUN-01; the factory throws `instrument count must be between 1 and 50, got 0` from its 2nd call.
Steps: apply run 1; advance 500 ms (1 batch); apply run 2 with 0 instruments; advance 5 s.
Expected: the last message is `error` (run 2, phase `run`) `Settings rejected by the generator: instrument count must be between 1 and 50, got 0`; nothing is posted afterwards and nothing for run 1 after the apply; the old generator is freed and produced no batch after the first.
Why it matters: an Apply the generator refuses must not keep showing old totals as if they were the new run's; the user sees the error and applies valid settings.

## RUN-20 — Reports rejected settings without starting anything when there is no previous run
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0008; docs/requirements.md §3 (meaningful errors).
Setup: as RUN-01; the factory always throws `instrument count must be between 1 and 50, got 0`.
Steps: apply run 1 with 0 instruments; advance 5 s.
Expected: exactly one message: `error` (run 1, phase `run`) `Settings rejected by the generator: instrument count must be between 1 and 50, got 0`.
Why it matters: with nothing to fall back to, the controller must report and stay idle, without a running status or timers.

## RUN-21 — Reports an instrument count the Wasm constructor rejects with the Rust message
File: [wasm-generator.spec.ts](src/app/core/producer/wasm-generator.spec.ts)
Requirement: GEN-30/GEN-34 (the Rust error and its text), seen from JavaScript; ADR 0008; closes the "JS error path of `Producer`" known gap.
Setup: `RunController` with the factory from the real compiled Wasm (`loadWasmGenerator(bytes)`), seed 7, fake timers.
Steps: apply run 1 with 0 instruments, 100 updates, 500 ms; advance 500 ms.
Expected: exactly one message: `error` (run 1, phase `run`) `Settings rejected by the generator: instrument count must be between 1 and 50, got 0`. Verified to fail when thrown values are turned into text with `String(error)` instead of `.message`.
Why it matters: proves that `JsError` from the wasm-bindgen constructor arrives in JavaScript as an `Error` with the readable Rust message.

## RUN-22 — Drops a batch size the Wasm rejects and reports the Rust message
File: [wasm-generator.spec.ts](src/app/core/producer/wasm-generator.spec.ts)
Requirement: GEN-33/GEN-34, seen from JavaScript; ADR 0008; closes the "JS error path of `Producer`" known gap.
Setup: as RUN-21.
Steps: apply run 1 with 2 instruments, 1001 updates per batch, 500 ms; advance 500 ms.
Expected: the last message is a run-1 snapshot with `droppedBatches` 1 and `lastBatchError` `batch size must be between 1 and 1000, got 1001`.
Why it matters: proves that `JsError` from `nextBatch` reaches the dropped-batch path with the Rust text.

## RUN-23 — Treats a Wasm trap while creating a generator as final, not as rejected settings
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0008 (a Wasm trap is final, wherever it happens); docs/requirements.md §3 (meaningful errors).
Setup: as RUN-01; the factory throws `WebAssembly.RuntimeError('unreachable')` from its 2nd call.
Steps: apply run 1; apply run 2 (the factory traps); advance 5 s; resume run 2.
Expected: the run-1 generator never produced a batch (the old run stopped); exactly two `error` messages, both run 2, phase `fatal`, `The generator crashed and cannot continue: unreachable` (one for the apply, one for the resume).
Why it matters: a trap in the constructor leaves the module as untrustworthy as a trap in `nextBatch`; keeping the old run on it would hide that.

## RUN-24 — Absorbs the time a batch took into the wait before the next one
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0006 (option 4 since 2026-12-13: the next batch is planned one interval after the previous planned start); docs/requirements.md §2 (nominal rate = updates per batch / interval).
Setup: as RUN-01, defaults; the test clock is the fake-timer clock plus the time spent in batches; the first two batches take 30 ms each.
Steps: apply; advance 500 ms (first batch); advance 469 ms; advance 1 ms.
Expected: still 1 batch at t = 969; the 2nd batch runs at t = 970 (its planned start 1,000 on the controller's clock, 30 ms of which the first batch took). Verified to fail when the wait is the full interval.
Why it matters: if the batch time were added to the wait, the real period would be interval + batch time and the rate would fall below the nominal one. Renamed on 2026-12-13 (was "Subtracts the time a batch took…", which described the replaced option 3).

## RUN-25 — Starts the next batch without waiting when a batch took longer than the interval
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0006 (the wait is never negative; missed time is not made up with a burst).
Setup: as RUN-24; the first batch takes 600 ms, later ones 0.
Steps: apply; advance 501 ms; advance 498 ms (t = 999); advance 2 ms (t = 1001).
Expected: 2 batches at t = 501 (the slow one and one right after it); still 2 at t = 999; 3 at t = 1001 (a full interval after the 2nd). Verified to fail when the wait is the full interval.
Why it matters: a slow batch is followed by exactly one immediate batch, not by a catch-up burst and not by a full extra wait.

## RUN-26 — Ignores pause and resume that name a previous runId
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: CLAUDE.md "Architecture invariants" (every message carries a `runId`); docs/requirements.md §2 (a previous run must not affect the new one).
Setup: as RUN-01, defaults.
Steps: apply run 1, apply run 2; pause run 1 and advance 500 ms; pause run 2, resume run 1, advance 5 s.
Expected: run 2 produced its 1st batch despite the stale pause, and nothing after its own pause despite the stale resume; the only status after the second apply is `paused` for run 2.
Why it matters: a late command from an old run must not pause or restart the current one.

## RUN-28 — Ignores a second pause while paused and a second resume while running
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: docs/requirements.md §1 (Pause/Resume control); ADR 0006 (one batch per interval).
Setup: as RUN-01, defaults.
Steps: apply; resume while running; advance 1000 ms; pause twice; resume twice; advance 1000 ms.
Expected: 2 batches before the pause; the second pause posts nothing; 4 batches in total afterwards (not 6); exactly two `status running` messages (apply and the first resume). Passed on arrival (the guards already existed); verified to fail when resume does not check that a batch timer is pending.
Why it matters: a double click on Resume must not start a second timer and double the generation rate.

## RUN-29 — Creates one Worker and sends apply with the default settings as run 1
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §2 ("The application starts with the defaults"); ADR 0008 "Contract with the main thread" (send `apply` right after creating the Worker, without waiting for a status); CLAUDE.md invariant "`ProducerService` … creates the single Worker once".
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: inject the service.
Expected: the factory was called once; the Worker received exactly `apply` with runId 1 and `DEFAULT_SETTINGS` (5, 100, 500); `settings()` equals the defaults.
Why it matters: the Worker reports init errors only in answer to a command, so without this first `apply` a failed Wasm load would leave the app hanging in "starting" forever.

## RUN-30 — Reports starting with no rows before the Worker answers
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §1 ("Before any data arrives, show unavailable values and zero volume"; basic producer status).
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: inject the service; read the signals without any Worker message.
Expected: status `starting`; `rows()` empty; `droppedBatches()` 0; `lastBatchError()` null.
Why it matters: pins the initial state the dashboard renders before the first snapshot. Passed on arrival (the skeleton already had these initial values); it guards against a later change of the initial state.

## RUN-31 — Exposes the rows and the status the Worker reports for the current run
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §1 (live table, producer status); CLAUDE.md invariant (Worker → Angular snapshots with one row per instrument).
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: emit `status running` for run 1, then a snapshot for run 1 with rows ALFA (volume 40) and BETA (volume 0).
Expected: status `running`; `rows()` equals the snapshot rows.
Why it matters: the basic path from the Worker to the signals the dashboard reads.

## RUN-32 — Drops snapshots, statuses and errors that carry a previous runId
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §2 ("Results from a previous run must not overwrite the new run's state"); §4 ("rejection of results from a previous run"); CLAUDE.md invariant "the main thread drops any message with a stale `runId`".
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: apply new settings (run 2); emit `status running` and a snapshot (ALFA, volume 0) for run 2; then emit for run 1 a snapshot with volume 999, `status paused` and an `error`.
Expected: `rows()` still holds the run 2 snapshot; status still `running`.
Why it matters: a message of the old run already in flight when Apply is pressed must not show old totals, a pause or an error as the new run's. Verified to fail when the runId check is removed.

## RUN-33 — Applies new settings as the next run and clears the previous run's values
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §2 ("An Apply action starts a new run with the new settings and clears the previous run's values and totals"); §4 ("the reset behavior when settings are applied"); CLAUDE.md invariant "Apply increments it".
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: emit `status running` and a run 1 snapshot (ALFA volume 40, 2 dropped batches, last error `bad batch`); call `apply({2, 10, 50})`.
Expected: the last posted command is `apply` with runId 2 and the new settings; `settings()` is the new settings; `rows()` empty; status `starting`; `droppedBatches()` 0; `lastBatchError()` null; still one Worker.
Why it matters: without the immediate clear the old run's numbers would stay on screen until the new run's first snapshot. Verified to fail when the rows are not cleared.

## RUN-34 — Sends pause and resume for the current run and changes status only when the Worker confirms
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §1 (Pause/Resume control, producer status); §4 (pause/resume behavior); ADR 0010 (the Worker is the only source of the status).
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: apply (run 2) and emit `status running`; `pause()`; check; emit `status paused`; check; `resume()`; check; emit `status running`; check.
Expected: `pause` and `resume` are posted with runId 2; after each call the status is unchanged (`running`, then `paused`) until the Worker's `status` message changes it.
Why it matters: the UI must show what the Worker is really doing, not what was requested; a command for an old run would be ignored by the Worker (RUN-26).

## RUN-35 — Shows an error the Worker reports for the current run with its phase and text
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §3 ("Show meaningful initialization errors"); ADR 0008 (error messages with phase `init` or `run`).
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: emit an `error` for run 1 with phase `init` and `Failed to load the market data generator: 404 Not Found`.
Expected: status `error` with phase `init` and the same message.
Why it matters: the Worker's readable text and its phase (reload vs. Apply) must reach the UI unchanged.

## RUN-36 — Keeps the final snapshot of a run that stopped with an error
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: ADR 0008 (a stopped run posts a final snapshot, then the error); docs/requirements.md §1 (producer status).
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: emit a run 1 snapshot (ALFA volume 40), then an `error` with phase `run` and `Generation stopped`.
Expected: status `error`, phase `run`, that message; `rows()` still holds the final snapshot.
Why it matters: an error must not wipe the totals collected before the run stopped.

## RUN-37 — Shows an init error when the Worker itself fails to start
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §3 ("Show meaningful initialization errors").
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: fire the Worker's `error` event as a plain `Event` without a message (what browsers send when the script fails to load, despite the DOM lib's `ErrorEvent` type).
Expected: status `error`, phase `init`, message `The producer Worker failed to start or crashed.`
Why it matters: a missing Worker chunk never answers any command, so without this the status would stay `starting` forever. The service must not rely on `event.message` existing.

## RUN-38 — Includes the Worker error text when the error event has one
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §3 ("Show meaningful initialization errors").
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: fire the `error` event with `Uncaught SyntaxError: Unexpected token`.
Expected: status `error`, phase `init`, message `The producer Worker failed to start or crashed: Uncaught SyntaxError: Unexpected token`.
Why it matters: when the browser provides a reason, it is shown instead of the generic text.

## RUN-39 — Exposes the dropped-batch count and the last batch error of the current run
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: ADR 0008 (each snapshot carries `droppedBatches` and `lastBatchError` for a non-blocking warning).
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: emit a run 1 snapshot with `droppedBatches` 3 and `lastBatchError` `batch size must be between 1 and 1000, got 0`.
Expected: `droppedBatches()` 3; `lastBatchError()` is that text.
Why it matters: dropped trades must be visible in the UI, not silently lost.

## RUN-40 — Terminates the Worker when the application is destroyed
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §3 ("clean up producer resources when they are … no longer needed"); CLAUDE.md invariant "`worker.terminate()` when the producer is no longer needed".
Setup: TestBed with `PRODUCER_WORKER_FACTORY` replaced by a factory that returns a `FakeWorker` (records posted commands, `emit` delivers a Worker message, `fail` fires the `error` event); the service is injected once.
Steps: check the Worker is alive; `TestBed.resetTestingModule()` (destroys the root injector).
Expected: `terminate()` was called.
Why it matters: the Worker and its Wasm memory must not outlive the application (for example when the app is destroyed in tests or embedded).

## RUN-41 — Keeps the Worker failure visible and sends nothing when Apply follows it
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §3 ("Show meaningful initialization errors"); ADR 0011 (a failed Worker is terminated; reload).
Setup: as RUN-29 (TestBed with a `FakeWorker` factory).
Steps: fire the Worker's `error` event as a plain `Event`; call `apply` with new settings, then `pause` and `resume`.
Expected: the status is still the init error from the event; the Worker received only the first `apply` (run 1, defaults).
Why it matters: a Worker whose script failed never answers, so an Apply that reset the status to `starting` would hide the error behind a spinner forever (found in spec review round 1). Failed before the fix with status `starting`.

## RUN-42 — Sends the next run's apply from a paused run and ignores the old run's late paused status
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §2 ("This also starts generation when the previous run was paused"; results of a previous run must not overwrite the new run's state); §4 (reset behavior when settings are applied).
Setup: as RUN-29 (TestBed with a `FakeWorker` factory).
Steps: emit `status paused` for run 1; `apply` new settings; emit a late `status paused` for run 1; check; emit `status running` for run 2.
Expected: the last posted command is `apply` with runId 2 and the new settings; status `starting` after the late run 1 message; `running` after the run 2 status.
Why it matters: pins the main-thread side of the spec's case of Apply from a paused run; that generation actually starts is the Worker's job, tested by RUN-07. Passed on arrival (covered by the general runId filter, RUN-32).

## RUN-43 — Terminates a Worker that fired its error event
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §3 ("clean up producer resources when they are replaced or no longer needed"); CLAUDE.md invariant "`worker.terminate()` when the producer is no longer needed"; ADR 0011.
Setup: as RUN-29.
Steps: fire the `error` event with `Uncaught RangeError: offset is out of bounds`.
Expected: `terminate()` was called.
Why it matters: an uncaught runtime error leaves the Worker alive with its timers and Wasm memory; the service never uses it again, so it must stop it (found in spec review round 2). Failed before the fix.

## RUN-44 — Drops a previous run's snapshot that arrives after Apply but before the new run answers
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §2 ("Results from a previous run must not overwrite the new run's state"); §4 (rejection of results from a previous run).
Setup: as RUN-29.
Steps: emit a run 1 snapshot (ALFA volume 40); `apply` new settings; emit another run 1 snapshot (volume 80) before any run 2 message.
Expected: `rows()` is empty.
Why it matters: the most likely real race: a snapshot already in flight when Apply is pressed. Passed on arrival (the runId filter, RUN-32); pins this ordering.

## RUN-45 — Keeps the applied settings apart from the object passed to apply
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: docs/requirements.md §2 ("Editing the form must not immediately affect the producer"); CLAUDE.md "The form holds *draft* settings; only Apply turns them into *applied* settings".
Setup: as RUN-29.
Steps: `apply` a copy of the new settings (the "draft"); then change the draft's `instrumentCount` to 50.
Expected: `settings()` still equals the settings at the moment of Apply.
Why it matters: if the form passes its draft object and keeps editing it, the applied settings shown in the UI must not change without Apply (found in spec review round 3). Failed before the fix.

## APP-10 — Shows the brand name in the header with a decorative logo outside the nav
File: [app.spec.ts](src/app/app.spec.ts)
Requirement: docs/design-system.md, App header (16 px white diamond and "Findev **Test**").
Setup: as APP-04.
Steps: create `App`; find `.brand` in the `header`.
Expected: text "Findev Test" (whitespace collapsed); `.brand__logo` has `aria-hidden="true"`; the brand is not inside `nav`.
Why it matters: the diamond is decoration and must not be announced; the brand stays out of the nav, so APP-04 still sees exactly two links. Also checks the space Angular would drop between "Findev" and the "Test" span.

## UI-01 — Formats integer cents as dollars with thousands separators and two decimals
File: [formatting.spec.ts](src/app/shared/formatting/formatting.spec.ts)
Requirement: docs/requirements.md §1 ("Format prices as currency"); docs/design-system.md, Formatting (`$1,284.55`).
Setup: a `PricePipe` instance (pure, no TestBed).
Steps: transform 128455, 10200 and 4 cents.
Expected: `$1,284.55`, `$102.00`, `$0.04`.
Why it matters: prices stay integer cents everywhere; this is the one place they become dollars. Covers grouping, trailing zeros and sub-dollar values.

## UI-02 — Rounds fractional cents only for display
File: [formatting.spec.ts](src/app/shared/formatting/formatting.spec.ts)
Requirement: docs/requirements.md §3 ("round calculated prices only for display"); worked example VWAP $101.50.
Setup: as UI-01.
Steps: transform 10150, 10149.5 and 10149.4 cents (VWAP is not rounded in `MetricsRow`).
Expected: `$101.50`, `$101.50`, `$101.49`.
Why it matters: VWAP arrives as fractional cents; the display must round half up to whole cents and not truncate.

## UI-03 — Shows an em dash for an unavailable price
File: [formatting.spec.ts](src/app/shared/formatting/formatting.spec.ts)
Requirement: docs/requirements.md §1 (unavailable value before data and for a zero denominator).
Setup: as UI-01.
Steps: transform `null`.
Expected: `—`.
Why it matters: last price, spread and VWAP are `null` until data arrives; they must not render as `$0.00` or `$NaN`.

## UI-04 — Formats volume as a grouped integer and zero as 0
File: [formatting.spec.ts](src/app/shared/formatting/formatting.spec.ts)
Requirement: docs/requirements.md §1 ("Before any data arrives, show … zero volume"); design-system Formatting (`10,206`).
Setup: a `VolumePipe` instance.
Steps: transform 10206 and 0.
Expected: `10,206` and `0`.
Why it matters: volume is never unavailable; before data it is `0`, not `—`.

## UI-05 — Shows imbalance with a sign, a real minus and two decimals
File: [formatting.spec.ts](src/app/shared/formatting/formatting.spec.ts)
Requirement: docs/requirements.md §1 ("imbalance as a value between −1 and +1"); worked example 0.20; design-system Signed value (sign always shown, color is not the only cue).
Setup: an `ImbalancePipe` instance.
Steps: transform 0.2, −0.63, 1, −1, 0.
Expected: `+0.20`, `−0.63` (U+2212), `+1.00`, `−1.00`, `0.00`.
Why it matters: the sign carries the meaning for users who cannot tell mint from pink; bounds ±1 render with two decimals.

## UI-06 — Shows an imbalance that rounds to zero as 0.00 without a sign
File: [formatting.spec.ts](src/app/shared/formatting/formatting.spec.ts)
Requirement: design-system Formatting (`0.00` has no sign).
Setup: as UI-05.
Steps: transform 0.004 and −0.004.
Expected: `0.00` for both.
Why it matters: without rounding first, these would show `+0.00` / `−0.00`, a sign with no visible value.

## UI-07 — Shows an em dash for an unavailable imbalance
File: [formatting.spec.ts](src/app/shared/formatting/formatting.spec.ts)
Requirement: docs/requirements.md §1 (zero denominator: bid and ask quantities both 0, or no data yet).
Setup: as UI-05.
Steps: transform `null`.
Expected: `—`.
Why it matters: a 0/0 imbalance must not show as `0.00`, which would claim a balanced book.

## UI-08 — Picks the tone from the value as displayed, so color and sign agree
File: [formatting.spec.ts](src/app/shared/formatting/formatting.spec.ts)
Requirement: design-system Signed value (`.value-positive` > 0, `.value-negative` < 0, `.value-zero`, `.value-unavailable`).
Setup: the pure `imbalanceTone` function.
Steps: call it with 0.2, −0.63, 0, 0.004, −0.004, `null`.
Expected: `positive`, `negative`, `zero`, `zero`, `zero`, `unavailable`.
Why it matters: a value shown as `0.00` must not be colored mint or pink; tone and text use the same rounding.

## UI-09 — Renders the label on the native button and marks the variant with a class
File: [button.spec.ts](src/app/shared/button/button.spec.ts)
Requirement: docs/design-system.md, Button (attribute component on a native `<button>`, variants primary and secondary); docs/requirements.md §1 (Pause/Resume control).
Setup: a host component with `<button appButton type="button" [variant]>Pause</button>`, variant in a signal.
Steps: render; read the text and classes; switch the variant to `secondary` and re-render.
Expected: text "Pause"; class `button--primary`, then `button--secondary` and no `button--primary`.
Why it matters: the label is projected into the real button (no wrapper element), and the variant class follows the input, which the styles key on.

## UI-10 — Keeps native disabled behavior: a disabled button fires no click
File: [button.spec.ts](src/app/shared/button/button.spec.ts)
Requirement: docs/design-system.md, Button ("type, disabled, focus and keyboard work without extra code"); Pause/Resume is disabled while starting or on error.
Setup: as UI-09, with `[disabled]` bound to a signal and a click counter.
Steps: click once while enabled; set disabled, re-render, click again.
Expected: one click counted; `button.disabled` is true and the second click is not counted.
Why it matters: a guard: if the directive ever moved to a wrapper element or a custom control, disabled would stop blocking clicks. It passed at once in the red step, because it checks native behavior that the directive must not break.

## UI-11 — Names the producer state: Starting…, Running, Paused, Error
File: [producer-status.spec.ts](src/app/dashboard/producer-status/producer-status.spec.ts)
Requirement: docs/requirements.md §1 ("a basic producer status"); docs/design-system.md, Producer status.
Setup: a host component binding `[status]` of `app-producer-status` to a signal; starts with `{ state: 'starting' }`.
Steps: read the live region's text (whitespace collapsed); set running, paused and an init error, reading after each.
Expected: "Producer Starting…", "Producer Running", "Producer Paused", "Producer Error".
Why it matters: every `ProducerStatus` state has a visible name. It also checks the space between "Producer" and the state: Angular drops inter-element whitespace, and without it a screen reader announces one word (failed that way before `&ngsp;` was added).

## UI-12 — Announces state changes through a polite live region
File: [producer-status.spec.ts](src/app/dashboard/producer-status/producer-status.spec.ts)
Requirement: docs/design-system.md, Producer status ("Announced with `aria-live="polite"`"); WCAG 4.1.3 Status Messages.
Setup: as UI-11.
Steps: render; find the `[aria-live]` element.
Expected: `aria-live="polite"`, and the state text is inside that element.
Why it matters: status changes happen without focus moving; screen-reader users learn about pause, resume and errors only through the live region.

## UI-13 — Shows a spinner while starting and a dot of the state otherwise, hidden from screen readers
File: [producer-status.spec.ts](src/app/dashboard/producer-status/producer-status.spec.ts)
Requirement: docs/design-system.md, Producer status (spinner for Starting…, colored dots for Running, Paused, Error).
Setup: as UI-11.
Steps: read `.status__indicator` classes and `aria-hidden` while starting; then for running, paused and error.
Expected: `--spinner` with `aria-hidden="true"` while starting; then `--running`, `--paused`, `--error`, and no `--spinner` on error.
Why it matters: the indicator modifier drives its color and shape; it is decorative, so the text, not the dot, carries the meaning.

## UI-14 — Puts the heading and the actions in the header and the rest in the body
File: [panel.spec.ts](src/app/shared/panel/panel.spec.ts)
Requirement: docs/design-system.md, Panel (header with title and an actions slot on the right, body below).
Setup: a host with `<app-panel heading="Market">`, a button marked `panelActions` and a paragraph.
Steps: render; look inside `.panel__header` and `.panel__body`; compare the section's `aria-labelledby` with the heading's id.
Expected: `h2` "Market" and the button in the header; the paragraph in the body; the section is labelled by the heading.
Why it matters: content projection by selector is easy to break silently (the actions would land in the body); the labelled section gives screen readers a named region.

## UI-15 — Shows an error line with role alert under the header only while there is an error
File: [panel.spec.ts](src/app/shared/panel/panel.spec.ts)
Requirement: docs/requirements.md §3 ("Show meaningful initialization errors"); docs/design-system.md, Inline alert (line under the panel header, `role="alert"`, no actions).
Setup: as UI-14, `[error]` bound to a signal, starting `null`.
Steps: render; set an error message; set `null` again.
Expected: no alert at first; then one `role="alert"` element with the message, placed right after the header; none after clearing.
Why it matters: the error must be announced and visible next to the producer controls, and must go away when a new run clears it.

## UI-16 — Shows the worked example formatted in a table with one row per instrument
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: docs/requirements.md §1 (live table, one row per instrument, five metrics; worked example $102, 40, $101.50, $0.04, 0.20).
Setup: `DashboardPage` with the real `ProducerService` over a `FakeWorker`.
Steps: emit running for run 1; emit a snapshot with the worked-example row (ALFA) and a second row (BETA, volume 10206).
Expected: header cells Instrument, Last price, Spread, Volume, VWAP, Imbalance; rows `ALFA $102.00 $0.04 40 $101.50 +0.20` and `BETA … 10,206 …`; the instrument cell is `th scope="row"`.
Why it matters: the whole path from a snapshot to the screen, with the worked example as the user sees it; the row header makes each cell's instrument clear to screen readers.

## UI-17 — Shows unavailable values and zero volume for an instrument before its first trade
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: docs/requirements.md §1 ("Before any data arrives, show unavailable values and zero volume"); the run controller posts such a snapshot as soon as a run starts.
Setup: as UI-16.
Steps: emit a snapshot with one row whose metrics are all `null` and volume 0.
Expected: `BETA — — 0 — —`; four cells carry `.value-unavailable` (volume does not).
Why it matters: the spec's before-data state, including the secondary color that keeps `—` readable (design-system contrast note).

## UI-18 — Colors imbalance by its sign
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: docs/design-system.md, Signed value (positive mint, negative pink, zero secondary).
Setup: as UI-16.
Steps: emit rows with imbalance 0.2, −0.63 and 0.
Expected: the imbalance cells have classes `table__num value-positive`, `table__num value-negative`, `table__num value-zero`.
Why it matters: wires `imbalanceTone` (UI-08) to the cell without dropping the right alignment class.

## UI-19 — Offers Pause while running and Resume while paused, sending the command for the current run
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: docs/requirements.md §1 (Pause/Resume control); docs/design-system.md, Button (Pause secondary, Resume primary); ADR 0010 (status changes only when the Worker confirms).
Setup: as UI-16.
Steps: emit running; read and click the button; emit paused; read and click again.
Expected: "Pause" with `button--secondary`, click posts `{ type: 'pause', runId: 1 }`; then "Resume" with `button--primary`, click posts `{ type: 'resume', runId: 1 }`.
Why it matters: the label follows the confirmed status, and each click sends the matching command for the current run.

## UI-20 — Disables Pause while the run is starting and after an error
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: docs/requirements.md §1 (basic producer status); there is no run to pause before the Worker confirms it, or after it stopped.
Setup: as UI-16.
Steps: read `disabled` right after creation (starting); emit running; emit a run error.
Expected: disabled, enabled, disabled.
Why it matters: a click while starting or stopped would send a command the Worker ignores, and the button would look broken.

## UI-21 — Shows an init error with a hint to reload and a run error with a hint to apply settings
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: docs/requirements.md §3 ("Show meaningful initialization errors"); ADR 0008 (init error: reload; run error: Apply restarts); ADR 0011.
Setup: as UI-16, twice (a fresh TestBed for the second case).
Steps: check no alert at start; emit an init error "Wasm failed to load"; in a new page emit a run error "Wasm trap.".
Expected: no alert, then "Wasm failed to load. Reload the page to try again."; "Wasm trap. Apply settings to start a new run." (no double period).
Why it matters: the two phases need different actions from the user; the text tells them which.

## UI-22 — Warns about skipped batches with the last batch error while the run continues
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: ADR 0008 (a dropped batch is counted and shown as a non-blocking warning).
Setup: as UI-16, run 1 running.
Steps: emit a snapshot with 1 dropped batch and an error; then with 3.
Expected: the warning line (`.panel__alert` inside `role="status"`) reads "1 batch failed and was skipped. Last error: Generator overflow", then "3 batches failed and were skipped. …"; there is no `role="alert"`; Pause stays enabled.
Why it matters: skipped trades are not in the totals; the user must see that, without the run looking stopped. A polite status, not an assertive alert, so a screen reader is not interrupted every time the count grows (spec review, 2026-12-13). Failed while the warning was an alert.

## UI-23 — Keeps a level-one page heading for the dashboard
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: WCAG 2.4.6 / axe `page-has-heading-one`; APP-01 and APP-03 read this heading.
Setup: as UI-16.
Steps: render; read the `h1`.
Expected: "Dashboard".
Why it matters: the design shows no page title, so the `h1` is visually hidden; this guards it against being dropped with the placeholder. It passed in the red step because the placeholder page already had it.

## UI-24 — Shows a full-width placeholder row until the first snapshot, and no data after an init error
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: docs/requirements.md §1 ("Before any data arrives, show unavailable values"); `ProducerService.rows()` is `[]` until the run's first snapshot (RUN-30), and stays `[]` after an init error.
Setup: as UI-16, twice (a fresh TestBed for the error case).
Steps: render with no messages; emit a snapshot with one row; in a new page emit an init error.
Expected: one body row with a `colspan="6"` cell "Waiting for data…"; no placeholder once rows arrive; "No data." after the init error.
Why it matters: before the Worker's first snapshot the instruments are not known yet, so the table cannot show per-instrument `—` rows; without a placeholder it showed only a header (spec review round 1).

## UI-25 — Leaves out the last error when a snapshot reports skipped batches without one
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: ADR 0008 (dropped-batch warning); the protocol types allow `droppedBatches > 0` with `lastBatchError: null`.
Setup: as UI-16.
Steps: emit a snapshot with 2 dropped batches and `lastBatchError: null`.
Expected: the warning line (inside `role="status"`) is "2 batches failed and were skipped." with no "Last error" part.
Why it matters: without the guard the line read "Last error: null" (spec review round 1 nit). Failed before the fix.

## UI-26 — Rounds half a cent up whatever the float error of the dollar value
File: [formatting.spec.ts](src/app/shared/formatting/formatting.spec.ts)
Requirement: docs/requirements.md §3 ("round calculated prices only for display"); spec review round 2, nit 2.
Setup: as UI-01.
Steps: transform 100.5 and 1000.5 cents (as doubles, 1.005 and 10.005 dollars are stored just below the half).
Expected: `$1.01` and `$10.01`.
Why it matters: the reviewer suspected `cents / 100` would round some half cents down. It passed at once: `Intl.NumberFormat` rounds the shortest decimal string of the number, not its binary value. Kept as a guard in case the formatter is replaced (for example by `toFixed`, which does round 1.005 down).

## UI-27 — Renders a native table with column headers and one row per item from each column value
File: [table.spec.ts](src/app/shared/table/table.spec.ts)
Requirement: ADR 0012 (one generic table component for every table; it renders a native `<table class="table">`); docs/design-system.md, Table.
Setup: a host component with two `Fruit` columns, Name (`rowHeader`) and Price (`align: 'end'`, `cellClass` gives `value-positive` above 1), rows Apple 0.50 (id 1) and Mango 2.25 (id 2), `trackBy` by id, `emptyMessage` "Nothing yet.".
Steps: render.
Expected: a `table.table`; header cells "Name", "Price", both `scope="col"`; body rows `["Apple","0.50"]`, `["Mango","2.25"]`.
Why it matters: the core contract of the component: columns drive the header and the cells, and the native table keeps its semantics and the global `.table` styles.

## UI-28 — Right-aligns end-aligned columns in the header and the body
File: [table.spec.ts](src/app/shared/table/table.spec.ts)
Requirement: ADR 0012 (one generic table component for every table; it renders a native `<table class="table">`); docs/design-system.md, Table.
Setup: a host component with two `Fruit` columns, Name (`rowHeader`) and Price (`align: 'end'`, `cellClass` gives `value-positive` above 1), rows Apple 0.50 (id 1) and Mango 2.25 (id 2), `trackBy` by id, `emptyMessage` "Nothing yet.".
Steps: render; read the classes of the header cells and of the first body row's cells.
Expected: `.table__num` on the Price header and cell only.
Why it matters: numbers are right-aligned in both header and cells; a header aligned differently from its column reads as a bug.

## UI-29 — Renders the cell of a row-header column as a row header
File: [table.spec.ts](src/app/shared/table/table.spec.ts)
Requirement: ADR 0012 (one generic table component for every table; it renders a native `<table class="table">`); docs/design-system.md, Table.
Setup: a host component with two `Fruit` columns, Name (`rowHeader`) and Price (`align: 'end'`, `cellClass` gives `value-positive` above 1), rows Apple 0.50 (id 1) and Mango 2.25 (id 2), `trackBy` by id, `emptyMessage` "Nothing yet.".
Steps: render; read the first body row's first and last cells.
Expected: first is `TH` with `scope="row"`; last is `TD`.
Why it matters: screen readers announce the instrument with every cell of its row only when that cell is a row header (WCAG 1.3.1).

## UI-30 — Adds the per-row classes of a column to its cell after the alignment class
File: [table.spec.ts](src/app/shared/table/table.spec.ts)
Requirement: ADR 0012 (one generic table component for every table; it renders a native `<table class="table">`); docs/design-system.md, Table.
Setup: a host component with two `Fruit` columns, Name (`rowHeader`) and Price (`align: 'end'`, `cellClass` gives `value-positive` above 1), rows Apple 0.50 (id 1) and Mango 2.25 (id 2), `trackBy` by id, `emptyMessage` "Nothing yet.".
Steps: render; read `className` of each Price cell.
Expected: `"table__num"` for Apple (empty `cellClass`), `"table__num value-positive"` for Mango.
Why it matters: tone and unavailable classes (`value-*`) sit on the cell itself, as the market table needs (UI-17, UI-18), and an empty class adds no stray space.

## UI-31 — Shows the empty message in one row spanning all columns while there are no rows
File: [table.spec.ts](src/app/shared/table/table.spec.ts)
Requirement: ADR 0012 (one generic table component for every table; it renders a native `<table class="table">`); docs/design-system.md, Table.
Setup: a host component with two `Fruit` columns, Name (`rowHeader`) and Price (`align: 'end'`, `cellClass` gives `value-positive` above 1), rows Apple 0.50 (id 1) and Mango 2.25 (id 2), `trackBy` by id, `emptyMessage` "Nothing yet.". The host sets `rows` to `[]` before the first render.
Steps: render; then set one row (Kiwi 1.00) and render again.
Expected: one body row whose `td` has `colspan="2"`, `.value-unavailable` and "Nothing yet."; after the row arrives, the body shows `["Kiwi","1.00"]` and no message.
Why it matters: a table with only a header looks broken; the dashboard relies on this for "Waiting for data…" (UI-24).

## UI-32 — Renders a cell template given for a column in place of its value, with the row as context
File: [table.spec.ts](src/app/shared/table/table.spec.ts)
Requirement: ADR 0012 (one generic table component for every table; it renders a native `<table class="table">`); docs/design-system.md, Table.
Setup: a host component with two `Fruit` columns, Name (`rowHeader`) and Price (`align: 'end'`, `cellClass` gives `value-positive` above 1), rows Apple 0.50 (id 1) and Mango 2.25 (id 2), `trackBy` by id, `emptyMessage` "Nothing yet.". The host adds `<ng-template appTableCell="name" [appTableCellRows]="rows()" let-fruit>` with a link "name #id".
Steps: render with the template on.
Expected: the Name cells hold links "Apple #1" and "Mango #2" (still inside the row-header `th`); the Price cell still shows "0.50" from `value`.
Why it matters: custom cells (links, buttons, badges) are the extension point that keeps the component simple; the typed `let-fruit` (`fruit.id`) also proves the template context is typed under strict templates.

## UI-33 — Renders the caption visually hidden, and no caption when none is given
File: [table.spec.ts](src/app/shared/table/table.spec.ts)
Requirement: ADR 0012 (one generic table component for every table; it renders a native `<table class="table">`); docs/design-system.md, Table.
Setup: a host component with two `Fruit` columns, Name (`rowHeader`) and Price (`align: 'end'`, `cellClass` gives `value-positive` above 1), rows Apple 0.50 (id 1) and Mango 2.25 (id 2), `trackBy` by id, `emptyMessage` "Nothing yet.". The second render sets `caption` to "Fruit prices".
Steps: render without a caption; reset TestBed; render with it.
Expected: no `caption` at first; then `table > caption` with "Fruit prices" and `.visually-hidden`.
Why it matters: a caption gives the table an accessible name without changing the design, and an empty caption element would be announced as nothing.

## UI-34 — Names the market table with a visually hidden caption
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: docs/ai/angular-best-practices.md (axe, WCAG AA); the panel heading labels the section, not the `<table>`; spec review round 1, nit 1.
Setup: as UI-16.
Steps: render; read `table.table > caption`.
Expected: text "Market data" with `.visually-hidden`.
Why it matters: a screen reader listing tables announces the table by its caption; without one it is an unnamed table. Failed before the fix.

## UI-35 — Tells the user to reload after the generator crashed, because Apply cannot recover
File: [dashboard-page.spec.ts](src/app/dashboard/dashboard-page.spec.ts)
Requirement: docs/requirements.md §3 (meaningful errors); ADR 0008 (a Wasm trap is final: every later command, Apply included, gets the same error).
Setup: as UI-16, run 1 running.
Steps: emit `error` with phase `fatal` and "The generator crashed and cannot continue: unreachable".
Expected: the alert reads "The generator crashed and cannot continue: unreachable. Reload the page to start a new run."; no warning line.
Why it matters: the old hint "Apply settings to start a new run." sent the user to an action that cannot work after a trap (spec review round 2). Failed before the fix.

## UI-36 — Shows a warning line under the header in a polite status region, not as an alert
File: [panel.spec.ts](src/app/shared/panel/panel.spec.ts)
Requirement: docs/design-system.md, Inline alert (warning variant); docs/ai/angular-best-practices.md (WCAG AA, ARIA); ADR 0008 (non-blocking warning).
Setup: as UI-14, `[warning]` bound to a signal, starting `null`.
Steps: render; set "2 batches failed and were skipped."; set `null` again.
Expected: a `role="status"` element right after the header exists from the start and is empty, with no `.panel__alert`; then it holds a `.panel__alert` with the text and there is no `role="alert"`; empty again after clearing.
Why it matters: a polite live region must already be in the DOM to announce its text; an assertive alert for a repeating warning would interrupt a screen reader on every snapshot. Failed before the fix.

## RUN-46 — Keeps the fatal phase when the Worker answers a new Apply after a crash
File: [producer-service.spec.ts](src/app/core/producer/producer-service.spec.ts)
Requirement: ADR 0008 revision (a Wasm trap is phase `fatal`, also in answers to later commands); docs/requirements.md §2 (Apply starts a new runId).
Setup: as RUN-35.
Steps: emit a `fatal` error for run 1; call `apply(DEFAULT_SETTINGS)`; emit the same `fatal` error for run 2.
Expected: `apply` posts runId 2; status is `{ state: 'error', phase: 'fatal', message }`.
Why it matters: closes the gap between RUN-18/RUN-23 (Worker side) and UI-35 (page side): after a trap, the Worker's answer to the new run must reach the page as `fatal`, so the hint stays "Reload the page…" (spec review round 4). A guard: it passed at once, since the service passes the phase through.

## SET-01 — Accepts the default settings
File: [settings-form.spec.ts](src/app/settings/settings-form.spec.ts)
Requirement: docs/requirements.md §2 (defaults 5, 100, 500; "The application starts with the defaults").
Setup: a Signal Form over `settingsSchema` with `DEFAULT_SETTINGS`, created with the TestBed injector.
Steps: read the root field's `valid()`.
Expected: `true`.
Why it matters: the form opens with the applied (default) settings; they must not show as errors. Passed in the red step, because an empty schema accepts everything; it guards against a range that excludes a default.

## SET-02 — Accepts both ends of every allowed range
File: [settings-form.spec.ts](src/app/settings/settings-form.spec.ts)
Requirement: docs/requirements.md §2 (ranges 1–50, 1–1,000, 50–2,000, inclusive).
Setup: as SET-01, one form at the lower bounds (1, 1, 50) and one at the upper bounds (50, 1000, 2000).
Steps: read `valid()` of both.
Expected: both `true`.
Why it matters: catches an off-by-one (`<` instead of `<=`). Passed in the red step like SET-01; it fails if a bound is made exclusive.

## SET-03 — Rejects a value just outside the range with the range in the message
File: [settings-form.spec.ts](src/app/settings/settings-form.spec.ts)
Requirement: docs/requirements.md §2 (allowed ranges; "a validated form"); wireframe error text "Must be an integer from 50 to 2,000".
Setup: as SET-01, one form one below every minimum (0, 0, 49), one above every maximum (51, 1001, 2001).
Steps: read each field's error messages.
Expected: exactly one message per field: "Must be an integer from 1 to 50", "… 1 to 1,000", "… 50 to 2,000" (grouped thousands).
Why it matters: both sides of every range are checked, and the field shows one clear message, not a stack of min/max/required errors.

## SET-04 — Rejects a fractional value inside the range
File: [settings-form.spec.ts](src/app/settings/settings-form.spec.ts)
Requirement: docs/requirements.md §2 ("All settings must be integers").
Setup: as SET-01 with instrument count 2.5.
Steps: read the instrument count errors.
Expected: exactly "Must be an integer from 1 to 50".
Why it matters: a number input accepts `2.5`; a min/max check alone would let it through to the Worker.

## SET-05 — Rejects an empty field
File: [settings-form.spec.ts](src/app/settings/settings-form.spec.ts)
Requirement: docs/requirements.md §2 (every setting is required to start a run); Signal Forms bind an empty number input as `null`.
Setup: as SET-01 with updates per batch `null`.
Steps: read the field errors and the form's `valid()`.
Expected: exactly "Must be an integer from 1 to 1,000"; form invalid.
Why it matters: `null` passes a plain min/max validator (Angular skips `null`), so without this an empty field would be valid.

## SET-06 — Reports an error only on the field that is wrong
File: [settings-form.spec.ts](src/app/settings/settings-form.spec.ts)
Requirement: docs/requirements.md §2 (inline validation per setting); wireframe "Settings (invalid draft)".
Setup: as SET-01 with batch interval 20, the rest default.
Steps: read `valid()` of each field and of the form.
Expected: count and updates valid; interval invalid; form invalid.
Why it matters: the error appears next to the field that caused it, and one bad field still blocks Apply.

## UI-37 — Links the label and the hint to a native number input
File: [number-field.spec.ts](src/app/shared/number-field/number-field.spec.ts)
Requirement: docs/design-system.md, Form field (label linked with `for`/`id`, message linked with `aria-describedby`) and Input (`.input` on a native `<input>`); docs/requirements.md §2 (integer settings).
Setup: a host with `<app-number-field label hint [field]>` bound to a Signal Form field `{ interval: 500 }` with a ≥ 50 validator whose error carries the message "Must be an integer from 50 to 2,000".
Steps: render; read the label, the input's attributes and the message.
Expected: label "Batch interval, ms" with `for` = the input's non-empty id; input has class `input`, `type="number"`, `step="1"`, `aria-describedby` = the message id; message "Integer, 50–2,000".
Why it matters: clicking the label focuses the input, and screen readers read the hint (later the error) with the field.

## UI-38 — Writes what is typed into the draft model
File: [number-field.spec.ts](src/app/shared/number-field/number-field.spec.ts)
Requirement: CLAUDE.md (the form holds draft settings with Signal Forms); docs/requirements.md §2 ("Editing the form must not immediately affect the producer" — the edit lands only in the draft).
Setup: as UI-37.
Steps: check the input shows 500; type 750 (input event).
Expected: the model is `{ interval: 750 }`, a number, not the string "750".
Why it matters: the `[formField]` binding is inside the component; this proves values flow both ways and stay numbers.

## UI-39 — Shows the validator error message in place of the hint once an invalid field is left
File: [number-field.spec.ts](src/app/shared/number-field/number-field.spec.ts)
Requirement: docs/requirements.md §2 ("a validated form"); docs/design-system.md, Form field (error replaces the hint, input gets `aria-invalid`); ADR 0013 (errors after blur or Apply).
Setup: as UI-37.
Steps: type 20; read the message and `aria-invalid`; blur; read again.
Expected: while typing, still the hint and no `aria-invalid="true"`; after blur, the validator's message "Must be an integer from 50 to 2,000" (NumberField has no `error` input) with class `number-field__message--error`, and `aria-invalid="true"`.
Why it matters: the user is not shouted at mid-typing, but sees the error as soon as they leave the field; the red border keys on `aria-invalid`.

## UI-40 — Goes back to the hint when a touched field becomes valid
File: [number-field.spec.ts](src/app/shared/number-field/number-field.spec.ts)
Requirement: as UI-39.
Setup: as UI-37.
Steps: type 20, blur, type 60.
Expected: hint text, no error class, no `aria-invalid="true"`.
Why it matters: a fixed field must not keep a stale error; once touched, the message follows the value on every keystroke.

## UI-41 — Gives every field its own input id
File: [number-field.spec.ts](src/app/shared/number-field/number-field.spec.ts)
Requirement: docs/design-system.md, Form field (`for`/`id`, `aria-describedby`); axe `duplicate-id`.
Setup: render the host twice.
Steps: compare the input ids and the message ids.
Expected: both differ.
Why it matters: the settings page has three fields; shared ids would link every label to the first input.

## SET-07 — Opens with the settings of the current run
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: docs/requirements.md §2 ("The application starts with the defaults"; Apply turns the draft into the applied settings); ADR 0013 (the draft starts from the applied settings each time the page opens).
Setup: `SettingsPage` with the real `ProducerService` over a `FakeWorker`; before the page is created, the service applies 12 / 300 / 250.
Steps: render; read the labels and the input values.
Expected: labels "Instrument count", "Updates per batch", "Batch interval, ms"; values "12", "300", "250".
Why it matters: the form shows what is running now, not the defaults, after an earlier Apply.

## SET-08 — Does not touch the producer while the form is edited
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: docs/requirements.md §2 ("Editing the form must not immediately affect the producer").
Setup: as SET-07, defaults.
Steps: note how many commands were posted; type 20 into the count and 1000 into the interval.
Expected: no new command; `producer.settings()` still 5 / 100 / 500.
Why it matters: the draft/applied split is the core of the page; a binding straight to the service would restart the run on every keystroke.

## SET-09 — Starts a new run with the draft settings on Apply
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: docs/requirements.md §2 ("An Apply action starts a new run with the new settings"); CLAUDE.md (Apply increments the runId).
Setup: as SET-07.
Steps: type 20, 250, 1000; click Apply.
Expected: the last command is `{ type: 'apply', runId: 2, settings: { instrumentCount: 20, updatesPerBatch: 250, batchIntervalMs: 1000 } }` with numbers; `producer.settings()` equals those settings.
Why it matters: the whole path from typed text to the Worker command, as integers under a new runId.

## SET-10 — Clears the previous run's values on Apply and ignores its late snapshot
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: docs/requirements.md §2 (Apply "clears the previous run's values and totals"; "Results from a previous run must not overwrite the new run's state"); §4 ("the reset behavior when settings are applied").
Setup: as SET-07; the Worker emits a run-1 snapshot with the worked-example row.
Steps: check the row is shown by the service; click Apply; emit the same run-1 snapshot again.
Expected: rows `[row]`, then `[]` after Apply, still `[]` after the late snapshot.
Why it matters: the reset and the stale-run guard, triggered from the page the user really uses (RUN-33 covers the service alone).

## SET-11 — Starts a new run from a paused one on Apply
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: docs/requirements.md §2 ("This also starts generation when the previous run was paused").
Setup: as SET-07; the Worker reports run 1 paused.
Steps: click Apply.
Expected: an `apply` with runId 2 is posted; status is `starting` (no longer paused).
Why it matters: Apply must not inherit the paused state of the old run.

## SET-12 — Blocks Apply while the draft is invalid and shows every field error
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: docs/requirements.md §2 ("a validated form"); ADR 0013 (Apply stays enabled; an invalid draft blocks it and marks every field touched).
Setup: as SET-07.
Steps: type 0 into the count and 20 into the interval (no blur); click Apply.
Expected: only the bootstrap `apply` was ever posted; settings still 5; messages "Must be an integer from 1 to 50", "Integer, 1–1,000", "Must be an integer from 50 to 2,000"; `aria-invalid` true, absent, true.
Why it matters: the user sees why nothing happened, on every invalid field, including ones never blurred, and the valid field keeps its hint.

## SET-13 — Blocks Apply for an empty or fractional field
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: docs/requirements.md §2 ("All settings must be integers"); SET-04, SET-05.
Setup: as SET-07.
Steps: clear updates per batch, Apply; set it back to 100, type 2.5 into the count, Apply.
Expected: only the bootstrap `apply` was posted.
Why it matters: an empty number input binds as `null` and 2.5 passes a range check; neither may reach the Worker.

## UI-42 — Keeps Apply enabled as the primary submit button, with a note on what it does
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: docs/design-system.md, Button (Apply is `primary`); wireframe "Settings (invalid draft)" (Apply enabled with an invalid field, footer note); ADR 0013.
Setup: as SET-07; type 0 into the count.
Steps: read the submit button inside the form and the note.
Expected: "Apply", class `button--primary`, not disabled; note "Apply starts a new run and clears current values."
Why it matters: a disabled Apply would give no reason; the note warns that the current values will be lost.

## UI-43 — Confirms a successful Apply in a polite live region, with a link to the dashboard, until the next edit
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: ADR 0013 (after Apply the page stays, confirms it and links to the dashboard); WCAG 4.1.3 Status Messages.
Setup: as SET-07, with `provideRouter([])`.
Steps: click Apply; read the note, its `aria-live` and the link inside it; type 7 into the count.
Expected: "Applied. A new run has started. Go to the dashboard" with `aria-live="polite"`; the link text is "Go to the dashboard" with `href="/"`; back to "Apply starts a new run and clears current values." after the edit.
Why it matters: without feedback Apply looks like it did nothing (the run starts on the other page); the link takes the user to the result; a stale "Applied" next to an unapplied edit would mislead. Updated on 2026-12-13 when the user asked for the link.

## UI-44 — Has a level-one page heading and a panel titled Producer settings
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: WCAG 2.4.6 / axe `page-has-heading-one`; wireframe panel title "Producer settings"; APP-02 reads the `h1`.
Setup: as SET-07.
Steps: read the `h1` and the panel heading.
Expected: "Settings" and "Producer settings".
Why it matters: keeps the page structure the same as the dashboard (hidden `h1`, panel `h2`). The placeholder page had the `h1` but no panel, so it failed in the red step.

## UI-45 — Shows a failed producer with a hint to reload, since Apply cannot help
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: docs/requirements.md §3 ("Show meaningful initialization errors"); ADR 0011 (after a Worker failure later commands are not sent).
Setup: as SET-07.
Steps: fire the Worker's error event with "Script error".
Expected: a `role="alert"` line "The producer Worker failed to start or crashed: Script error. Reload the page to try again."
Why it matters: after a Worker failure Apply is silently ignored; the page must say why.

## UI-46 — Shows a crashed generator with a hint to reload, since Apply cannot help
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: ADR 0013 (init and fatal errors are shown on the settings page); producer-protocol `fatal` phase (every later command fails until a reload).
Setup: as SET-07.
Steps: emit a run-1 error with phase `fatal` and message "Wasm trap".
Expected: a `role="alert"` line "Wasm trap. Reload the page to start a new run."
Why it matters: after a trap Apply is answered with the same fatal error; the page must say that only a reload helps, with the same hint the dashboard uses (`producerErrorAlert`, UI-51).

## UI-47 — Does not show a run error, since Apply starts a new run
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: ADR 0013; ADR 0008 (a run error stops the run; Apply restarts).
Setup: as SET-07.
Steps: emit a run-1 error with phase `run`.
Expected: no `role="alert"` element.
Why it matters: on this page the user is about to fix a run error with Apply; an alert telling them to apply settings would be noise. Passed in the red step, because the alert then covered only `init`; it guards the phase filter.

## UI-48 — Does not confirm Apply after the Worker has failed
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: ADR 0013 (confirm only a run that starts; revision 2026-12-13: no Apply while a reload-only error is shown); ADR 0011 (after a Worker failure `apply()` sends nothing); spec review round 1, should-fix 2.
Setup: as SET-07; fire the Worker's error event.
Steps: click Apply with the valid defaults.
Expected: the note reads "Apply is unavailable until the page is reloaded."
Why it matters: next to a "Reload the page" alert the page claimed a new run had started. Failed before the fix; the expected note changed with the ADR 0013 revision.

## UI-49 — Ignores a stale-run error after a crash blocked Apply
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: ADR 0013 revision 2026-12-13 (no Apply while an `init` or `fatal` error is shown); CLAUDE.md "Architecture invariants" (a message with a stale `runId` is dropped).
Setup: as SET-07; emit a run-1 `fatal` error.
Steps: click Apply; emit a run-2 `fatal` error.
Expected: still only the initial apply was sent (1); the note reads "Apply is unavailable until the page is reloaded."
Why it matters: Apply was blocked, so no run 2 exists and a run-2 message must not change what the page shows. Renamed on 2026-12-13 (was "Drops the confirmation when the generator answers Apply with a fatal error"): after the revision Apply is no longer sent here, so the old name was wrong; the original scenario is now UI-56.

## UI-50 — Ends a message with a period unless it already ends a sentence
File: [formatting.spec.ts](src/app/shared/formatting/formatting.spec.ts)
Requirement: UI-21 and UI-45 (alert text "Wasm trap. …" with no double period); spec review round 1, nit 2.
Setup: the pure `withPeriod` function.
Steps: call it with "Wasm trap", "Wasm trap.", "Failed!", "Why?".
Expected: "Wasm trap.", "Wasm trap.", "Failed!", "Why?".
Why it matters: the helper is now shared by both pages; it passed at once, because it moved unchanged from the dashboard.

## UI-51 — Adds what the user can do to the error, one hint per phase
File: [producer-error.spec.ts](src/app/shared/producer-error/producer-error.spec.ts)
Requirement: docs/requirements.md §3 ("Show meaningful initialization errors"); ADR 0008 (init: reload; run: Apply restarts), ADR 0011, `fatal` phase (reload); spec review round 2, should-fix 1 (the copy moved from `core/` to `shared/`).
Setup: the pure `producerErrorAlert` function.
Steps: call it for `init` "Wasm failed to load", `run` "Rejected settings.", `fatal` "Wasm trap".
Expected: "Wasm failed to load. Reload the page to try again.", "Rejected settings. Apply settings to start a new run.", "Wasm trap. Reload the page to start a new run."
Why it matters: both pages build their alert from this one function, so the hints cannot drift apart; also checks no double period.

## UI-52 — Drops the confirmation when the new run fails with a run error
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: ADR 0013 (confirm only a run that starts); spec review round 2, nit 2.
Setup: as SET-07.
Steps: click Apply; emit a run-2 error with phase `run`.
Expected: the note is "Apply starts a new run and clears current values."
Why it matters: the run error itself is not shown here (UI-47, the dashboard shows it), but the page must not keep saying a new run has started. Failed before the fix.

## RUN-47 — Absorbs a late timer by planning each batch from the previous planned start
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0006 (option 4, chosen 2026-12-13 after the measurement of 19.12 batches/s against a nominal 20/s); docs/requirements.md §2 (nominal rate).
Setup: as RUN-24; batches take 0 ms; `delayClock` moves the controller's clock forward without firing timers, like a timer that fires late.
Steps: apply; advance 499 ms; delay the clock 3 ms; advance 1 ms; advance 496 ms; advance 1 ms.
Expected: 1 batch after the late first one (planned 500, ran at 503); still 1 at fake time 996 (controller clock 999); 2 at fake time 997 (controller clock 1,000, the planned start).
Why it matters: with option 3 each few ms of timer lateness lengthened every period; the measurement showed about 2.3 ms per 50 ms, a 4.4% rate loss.

## RUN-48 — Runs at most one batch at once after a timer that fired more than an interval late
File: [run-controller.spec.ts](src/app/core/producer/run-controller.spec.ts)
Requirement: ADR 0006 (option 4: if the planned moment has passed, the next batch runs at once and the plan restarts from now; missed time is never made up with a burst).
Setup: as RUN-47.
Steps: apply; advance 499 ms; delay the clock 750 ms (the batch planned for 500 starts at 1,250 on the controller's clock); advance 2 ms; advance 498 ms; advance 1 ms.
Expected: 2 batches after the 2 ms (the late one and one right after it); still 2 after 498 ms more; 3 after 1 ms more (the plan restarted from 1,250, so the next one is due at 1,750).
Why it matters: a deadline timer that kept the old plan would fire a burst of catch-up batches after a long stall (for example a background tab); this pins exactly one.

## UI-53 — Moves focus to the first invalid field when Apply is blocked
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: ADR 0013 revision 2026-12-13 (focus on the first invalid field); docs/ai/angular-best-practices.md (WCAG AA focus management).
Setup: as SET-07.
Steps: type 20 into the third field and 0 into the first; click Apply; type 5 into the first; click Apply.
Expected: after the first Apply focus is on the first field; after the second, on the third field (now the first invalid one).
Why it matters: a blocked Apply showed errors but left focus on the button, so keyboard and screen-reader users got no feedback.

## UI-54 — Sends no Apply after a crash, keeping the reload alert and never confirming
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: ADR 0013 revision 2026-12-13 (no Apply while a `fatal` error is shown); ADR 0011.
Setup: as SET-07; emit a run-1 `fatal` error "Wasm trap".
Steps: click Apply.
Expected: only the initial apply was sent (1); the note reads "Apply is unavailable until the page is reloaded." the `role="alert"` text is "Wasm trap. Reload the page to start a new run."
Why it matters: before the fix Apply started a run that showed `Starting…`, hid the reload alert and announced "Applied" until the same crash came back.

## UI-55 — Sends no Apply after an init error, keeping the reload alert
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: ADR 0013 revision 2026-12-13 (no Apply while an `init` error is shown); docs/requirements.md §3 (meaningful initialization errors).
Setup: as SET-07; emit a run-1 `init` error "Failed to load the generator".
Steps: click Apply.
Expected: only the initial apply was sent (1); a `role="alert"` element is still shown.
Why it matters: the `init` half of the reload-only rule; Apply cannot fix a generator that failed to load.

## UI-56 — Drops the confirmation when a healthy run's Apply is answered with a fatal error
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: ADR 0013 (confirm only a run that starts) and its 2026-12-13 revision (the note after a reload-only error).
Setup: as SET-07; emit a run-1 `running` status.
Steps: click Apply; check the note; emit a run-2 `fatal` error "Wasm trap".
Expected: the note contains "Applied." after Apply; after the error it reads "Apply is unavailable until the page is reloaded."
Why it matters: takes over the original UI-49 scenario (Apply is sent, then the new run crashes), which the revision moved to a healthy starting state.

## UI-57 — Still sends Apply after a run error, since a new run is the fix
File: [settings-page.spec.ts](src/app/settings/settings-page.spec.ts)
Requirement: ADR 0013 revision 2026-12-13 (a `run` error still lets Apply through); ADR 0008.
Setup: as SET-07; emit a run-1 `run` error "Rejected settings".
Steps: click Apply.
Expected: two applies were sent (the initial one and this one).
Why it matters: guards the phase filter: blocking Apply on every error would leave the user no way out of a rejected run.

# Retired ids

- UI-27…UI-35 of the settings branch (never on main) were renumbered to UI-37…UI-45 on 2026-12-13, because the dashboard merge had taken UI-27…UI-36 first. The dashboard's UI-27…UI-36 keep their ids.

- UI-49 was renamed on 2026-12-13 (same id, same file); see its entry.
- RUN-24 was renamed on 2026-12-13 (same id, same file); see its entry.

- RUN-19 (rejected settings keep the previous run going under the new runId): retired on 2026-12-12 after spec review; continuing the old run under the new runId broke §2 (Apply clears the previous run). Replaced by RUN-27 (ADR 0008).
- GEN-19 (the mid moves by at most 2 cents per update): retired on 2026-12-12 when the additive ±2-cent step became a percentage step (ADR 0004); replaced by GEN-46.

# Known gaps

- ~~JS error path of `Producer`~~ Closed 2026-12-12 by RUN-21 (constructor) and RUN-22 (`nextBatch`), which run the compiled module.
