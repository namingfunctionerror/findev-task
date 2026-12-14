# Findev: realtime market dashboard

An Angular application with a live market dashboard and a settings page for
the data producer. Simulated market updates come from a Rust library compiled
to WebAssembly, which runs inside a Web Worker. The requirements are in
[docs/requirements.md](docs/requirements.md).

- **Live demo:** https://findev-task.pages.dev
- **Repository:** https://github.com/namingfunctionerror/findev-task

## Contents

- [Running locally](#running-locally)
- [Architecture](#architecture)
- [Key decisions](#key-decisions)
- [Assumptions and interpretations of the spec](#assumptions-and-interpretations-of-the-spec)
- [Testing](#testing)
- [Deployment](#deployment)

## Running locally

### Prerequisites

- [Bun](https://bun.sh) (the version is pinned in `package.json` →
  `packageManager`).
- [rustup](https://rustup.rs). The Rust toolchain, the `wasm32-unknown-unknown`
  target, rustfmt and clippy are installed automatically on first use from
  [generator/rust-toolchain.toml](generator/rust-toolchain.toml).

wasm-pack is a devDependency and comes with `bun install`.

```bash
bun install
bun run start   # builds the Wasm, then serves http://localhost:4200
```

### Commands

| Command | What it does |
|---|---|
| `bun install` | Install dependencies (CI uses `--frozen-lockfile`). |
| `bun run build:wasm` | Build the Wasm generator into `generator/pkg/` (wasm-pack). |
| `bun run start` | Build the Wasm generator, then serve the app at http://localhost:4200. |
| `bun run test` | Build the Wasm generator, then run the Angular unit tests (Vitest) once; three tests load the compiled module. `bun run test:watch` for watch mode (run `bun run build:wasm` first). |
| `cargo test` (in `generator/`) | Generator unit tests. |
| `node scripts/test-catalog.mjs check` | Check that `test-catalog.md` matches the tests (the pre-commit hook runs it). `node --test scripts/test-catalog.test.mjs` tests the checker itself. |
| `bun run lint` | Lint TypeScript and templates (angular-eslint), then check formatting (`prettier --check`). |
| `bun run format` | Format the code with Prettier (`.prettierrc`; Markdown and `generator/` are skipped, see `.prettierignore`). |
| `bun run build` | Build the Wasm generator, then the production app into `dist/findev-task/browser`. |
| `bun run build:app` | Production build of the Angular app only, plus a type check of the Web Worker entry; uses the existing `generator/pkg/`. |

Note: `bun test` starts Bun's own test runner, not the Angular tests. Use
`bun run test`.

Generator checks, run in `generator/`:

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

`generator/pkg/` (the wasm-pack output) is generated and not committed.

## Architecture

```
┌──────────── main thread ────────────┐        ┌──────────────── Web Worker ────────────────┐
│ Dashboard / Settings pages          │        │ RunController                              │
│        ▲  signals                   │ command│   batch timer, start / pause / resume      │
│        │                            │ ──────►│        │ nextBatch(size)                   │
│ ProducerService (root singleton)    │        │        ▼                                   │
│   one Worker, runId, status         │◄────── │ Rust/Wasm Producer → Int32Array, 7 ints    │
│                                     │snapshot│        │                     per update    │
└─────────────────────────────────────┘ ≤10 Hz │        ▼                                   │
                                               │ MetricsAggregator: O(instruments) totals   │
                                               └────────────────────────────────────────────┘
```

1. **Generator** ([generator/src](generator/src)), Rust compiled with
   wasm-bindgen. A `Producer` holds per-instrument state (mid price, book
   quantities) and a seeded SplitMix64 PRNG. `nextBatch(size)` returns a flat
   `Int32Array`, 7 ints per update: instrument index, trade price, trade
   quantity, bid, ask, bid quantity, ask quantity (prices in integer cents).
   The wasm-bindgen layer only validates inputs and returns `Result<_, JsError>`;
   the model is plain Rust, tested with `cargo test`.
2. **Worker** ([src/app/core/producer](src/app/core/producer)).
   `producer.worker.ts` loads the Wasm, checks that Rust and TypeScript agree
   on the update layout, and hands commands to `RunController`. The controller
   owns the batch timer and the run (start, pause, resume, Apply). Every batch
   goes through `MetricsAggregator`
   ([src/app/core/metrics](src/app/core/metrics)), which keeps last price,
   latest bid/ask and quantities, cumulative volume and cumulative notional per
   instrument. No event history is kept. After a batch, the Worker posts a
   snapshot with one row of derived metrics per instrument, at most once per
   100 ms.
3. **`ProducerService`** ([producer-service.ts](src/app/core/producer/producer-service.ts)),
   a root singleton started at bootstrap. It creates the only Worker once,
   sends `apply` with the default settings, and exposes the latest rows and the
   producer status as signals. Navigation never creates, restarts or
   terminates the Worker.
4. **Pages** read the signals and only format values (`—` for unavailable).
   The dashboard ([src/app/dashboard](src/app/dashboard)) shows the market
   table, the producer status and Pause/Resume. The settings page
   ([src/app/settings](src/app/settings)) edits a page-local draft with
   Signal Forms; only Apply sends it to `ProducerService.apply()`, which starts
   a new run.

Every message carries a `runId` ([producer-protocol.ts](src/app/core/producer/producer-protocol.ts)).
Apply increments it, and the main thread drops any message from an older run,
so a late snapshot of a replaced run never overwrites the new one.

## Key decisions

Each non-obvious choice has a short ADR (context, options, decision,
consequences) in [docs/decisions/](docs/decisions/).

| ADR | Decision |
|---|---|
| [0001](docs/decisions/0001-snapshot-rate.md) | Snapshots go to Angular after a batch, throttled to at most one per 100 ms: 2/s at defaults, ≤10/s at any generation rate. A worst-case DevTools trace showed no long tasks and no dropped frames. |
| [0002](docs/decisions/0002-hosting-and-ci.md) | Cloudflare Pages via Direct Upload from GitHub Actions: SPA fallback without workarounds, a preview URL for every PR branch. |
| [0003](docs/decisions/0003-tooling.md) | Vitest through `ng test`, angular-eslint + Prettier, `wasm-pack --target web` with the `.wasm` copied as an asset and loaded explicitly in the Worker. |
| [0004](docs/decisions/0004-generator-model.md) | Generator model: percentage random walk of the mid (±0.02% per update, kept in micro-cents), spread of 1–10 bps, book quantities as a bounded walk, trade side tilted by imbalance, own SplitMix64 PRNG. |
| [0005](docs/decisions/0005-metrics-aggregation.md) | Metrics are aggregated in TypeScript in the Worker; snapshots carry derived values (`null` when unavailable); every batch is validated before it is applied. |
| [0006](docs/decisions/0006-batch-timer.md) | Batch timer: deadline-based `setTimeout` (next start = previous planned start + interval), which absorbs batch time and late timers; missed time is never made up with a burst. Measured at the nominal 20 batches/s. |
| [0007](docs/decisions/0007-run-seed.md) | Each run's seed comes from `crypto.getRandomValues` in the Worker; tests inject a fixed source. |
| [0008](docs/decisions/0008-producer-errors.md) | Errors are classified: a failed batch is dropped and counted, 10 in a row stop the run, init errors and Wasm traps are final. |
| [0009](docs/decisions/0009-producer-start.md) | The producer starts at bootstrap (`provideAppInitializer`), whatever page is opened first. |
| [0010](docs/decisions/0010-producer-status-source.md) | Running/paused status changes only when the Worker confirms it; no optimistic UI state. |
| [0011](docs/decisions/0011-worker-failure.md) | A Worker that fires its `error` event is terminated, not recreated; the UI shows the error with a reload hint until the page is reloaded. |
| [0012](docs/decisions/0012-styling-approach.md) | Own CSS: design tokens as custom properties plus scoped component styles, no UI library or utility classes. |
| [0013](docs/decisions/0013-settings-form-behavior.md) | Settings form: a page-local draft, errors on blur or Apply with Apply always enabled, an in-place confirmation with a link to the dashboard. A blocked Apply focuses the first invalid field; after an error only a reload fixes, Apply sends nothing. |

The tokens and components are catalogued in
[docs/design-system.md](docs/design-system.md); every generator constant and
its origin is listed in [docs/generator-parameters.md](docs/generator-parameters.md).

## Assumptions and interpretations of the spec

- **Instruments by index.** Updates carry an instrument index (`0..N-1`), not
  a symbol string, to keep the transport a flat `Int32Array`. Rust holds a
  fixed list of 50 fictional tickers and exposes the index → symbol mapping;
  the Worker attaches symbols to snapshot rows.
- **Integer cents.** Every emitted price is integer cents. Internally the
  generator keeps the mid as an `i64` in micro-cents (millionths of a cent), so
  small percentage steps of cheap instruments accumulate instead of rounding
  to zero. VWAP is sent unrounded and rounded only for display.
- **Percentage price step.** The mid moves by −2..+2 basis points per update,
  the same relative move for a $10 and a $500 instrument. There is no mean
  reversion and trades do not move the price; the spec asks for no realistic
  exchange model. Start prices are random per instrument, $10–$500.
- **Bounds are guaranteed, not likely.** The mid is clamped to at least 1 cent
  and below an overflow guard (about $10.7M) that keeps `ask` inside `i32`;
  `0 < bid < ask` holds by construction. Book quantities stay in `0..=5000`;
  trade quantities are 1–100, with about 5% blocks of ×10.
- **Trade side.** The trade price is the bid or the ask, chosen by a coin
  tilted by order-book imbalance (25%–75% at the ask), which links the
  imbalance metric to the trades.
- **Sums as `number`.** Volume and notional are exact up to 2^53: at the
  maximum rate on one instrument at $500, about 34 hours; after that the VWAP
  error stays far below a cent.
- **Pause/Resume and Apply.** Pausing cancels the batch timer; nothing is
  generated or made up for the paused time. After Resume and Apply the first
  batch comes one interval later. Apply always starts a new run with a new
  seed and empty totals, also from a paused state. The one exception is an
  error that only a reload fixes (the Wasm did not load, the generator
  trapped or the Worker failed): then Apply sends nothing and the page says
  so (ADR 0013, revision).
- **Dropped batches.** A batch that the generator or the aggregator rejects is
  dropped as a whole; its trades are not counted, and the snapshot reports the
  number of dropped batches so the UI can warn about it.
- **Before the first snapshot.** The instrument symbols come from the
  generator, so until the Worker's first snapshot of a run (sent right after
  Apply, with `—` and volume 0 per instrument) the table shows one
  "Waiting for data…" row instead (ADR 0012, "Empty table").
- **Settings draft.** Unapplied edits live only on the settings page and are
  dropped when the user leaves it; the form always opens with the running
  settings. Settings do not survive a reload, as the spec allows.
- **"Each push redeploys."** Every push to a PR branch redeploys that branch's
  preview; every push to `main` (a merge) redeploys production.

## Testing

- **Red/green TDD.** Every behavior change starts with a failing test.
  Every implemented requirement in §4 of the
  [requirements](docs/requirements.md) has tests, and the worked
  example (10 @ $100, 30 @ $102) is a test verbatim (MET-01).
- **Stable test ids** at the start of each test name, so tests can be
  referenced from ADRs and reviews:

  | Prefix | Area | Runner |
  |---|---|---|
  | `GEN` | Rust generator: batch sizes, invariants over long seeded runs, PRNG reference values, input validation | `cargo test` |
  | `MET` | Metrics aggregator: worked example, zero denominators, isolation between instruments | `bun run test` |
  | `RUN` | Run controller, Worker host, Wasm loading, `ProducerService`: pause/resume, Apply reset, stale `runId` rejection, errors | `bun run test` |
  | `APP` | App shell and routing: start at bootstrap, one Worker across navigation | `bun run test` |
  | `SET` | Settings validation, draft vs Apply, reset on Apply | `bun run test` |
  | `UI` | Shared components, formatting, dashboard and settings page UI | `bun run test` |

  An id is never reused. GEN-19 and RUN-19 were retired when the behavior
  they tested changed (the price model in ADR 0004; RUN-27 replaced RUN-19).

- **Test catalog.** [test-catalog.md](test-catalog.md) describes every test
  by id: the requirement it covers, setup, steps, expected values and why it
  matters. `scripts/test-catalog.mjs` keeps it in sync with the code: a test
  without an entry, or one whose code changed since its entry was last
  reviewed, fails the pre-commit hook. Enable the hook once per clone with
  `git config core.hooksPath .githooks`.

- **Deterministic and fast.** Fixed seeds, fake timers and clocks, a fake
  Worker. No real-time waits and no network. Three tests load the compiled
  Wasm: they check that Rust and TypeScript agree on the update layout and
  that the generator's errors reach JavaScript.
- **CI** runs the unit tests (Angular and Rust) on every PR and every push to
  `main`, together with `cargo fmt`, clippy, lint and the production build.
  The test-catalog check runs in the local pre-commit hook, not in CI.

## Deployment

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) checks
every pull request and every push to `main`: generator format, clippy and
tests; app lint, tests and production build. When both pass, the build is
uploaded to Cloudflare Pages: `main` goes to production
(https://findev-task.pages.dev), a pull request branch to its own preview URL,
which a bot comment in the PR links. `main` is protected: changes go through a
PR with green CI. See [ADR 0002](docs/decisions/0002-hosting-and-ci.md).
