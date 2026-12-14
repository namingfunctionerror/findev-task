# Requirements

The requirements this project is built and reviewed against, restated from
the assignment brief. The brief itself is not part of the repository. Section
numbers (§1–§5) follow the brief, so references such as "§2" in code
comments, tests, ADRs and the test catalog point here.

Requirements are numbered `<section>.<n>` (for example 1.4). "Must" is a hard
requirement; "may" is a permitted choice. Where the brief left a choice open,
the decision is recorded in an ADR under [decisions/](decisions/).

## Scope

An Angular application with two pages, a live market dashboard and the
settings of the data producer. Simulated market data comes from a
WebAssembly library written for this project, running inside a Web Worker.

- **0.1** Required technologies: Angular, TypeScript, a Wasm library written
  by the candidate, a Web Worker, unit tests.
- **0.2** The Wasm language and toolchain, and any supporting libraries, are
  the candidate's choice (here: Rust + wasm-bindgen, in `generator/`).
- **0.3** AI assistance is allowed; the candidate must understand, test and
  be able to explain the implementation.

## §1 Dashboard page

- **1.1** A live table with one row per instrument. An instrument is a
  fictional asset identified by a symbol (for example `ALFA`).
- **1.2** Each row shows five metrics:

  | Metric | Definition |
  |---|---|
  | Last traded price | Price of the instrument's most recent trade. |
  | Bid–ask spread | `ask − bid` from the latest quote. |
  | Trading volume | Sum of trade quantities since the current run started. |
  | VWAP | `Σ(price × quantity) / Σ(quantity)` over the trades since the current run started. |
  | Order-book imbalance | `(bidQty − askQty) / (bidQty + askQty)` from the latest quote. |

- **1.3** Volume and VWAP are cumulative over the run, not rolling windows.
  Each trade counts exactly once. Book quantities (bid/ask quantity) never
  count as volume.
- **1.4** Before any data arrives, a metric shows an unavailable value and
  volume shows 0.
- **1.5** A metric whose formula has a zero denominator shows an unavailable
  value.
- **1.6** Prices are formatted as currency; imbalance as a number in
  [−1, +1].
- **1.7** A Pause/Resume control and a basic producer status are shown.
- **1.8** Pause stops generation. Resume keeps the current values and totals
  and does not generate data for the paused interval.

### Worked example (must be a test verbatim)

Trades 10 @ $100.00 and 30 @ $102.00; quote bid $101.96 / ask $102.00,
bid quantity 600 / ask quantity 400:

| Metric | Expected |
|---|---|
| Last traded price | $102.00 |
| Volume | 40 |
| VWAP | (100 × 10 + 102 × 30) / 40 = $101.50 |
| Spread | $0.04 |
| Imbalance | (600 − 400) / (600 + 400) = 0.20 |

## §2 Settings page

- **2.1** A validated form with three integer settings:

  | Setting | Meaning | Default | Range |
  |---|---|---:|---:|
  | Instrument count | Instruments to generate data for | 5 | 1–50 |
  | Updates per batch | Market updates in one batch, across all instruments | 100 | 1–1,000 |
  | Batch interval | Requested time between batches, ms | 500 | 50–2,000 |

- **2.2** Updates per batch is a total, not a per-instrument count
  (100 per 500 ms = 200 updates/s in total). An instrument may appear more
  than once in a batch.
- **2.3** Editing the form does not affect the producer. Only Apply does.
- **2.4** Apply starts a new run with the new settings, clears the previous
  run's values and totals, and starts generation even if the previous run
  was paused.
- **2.5** The application starts with the default settings (read as: it
  starts a run with them, [ADR 0009](decisions/0009-producer-start.md)).
- **2.6** Navigating between pages keeps the active run and its
  running/paused state, and never creates another producer.
- **2.7** Results of a previous run never overwrite the state of the current
  run.
- **2.8** Settings may be lost on a browser reload.

## §3 Wasm producer and Web Worker

- **3.1** The Wasm library generates market updates, not dashboard metrics.
  One update is one simulated trade plus the current quote of its
  instrument: instrument, trade price (integer cents), trade quantity, bid
  and ask (integer cents, so `10200` is $102.00), bid quantity, ask
  quantity. The transport format is the candidate's choice.
- **3.2** The generator keeps per-instrument state between calls and returns
  batches of exactly the requested size.
- **3.3** Prices evolve from the previous values of the instrument; they are
  not independent random draws.
- **3.4** Invariants of every update: every price (trade, bid, ask) > 0,
  bid < ask, trade quantity > 0, book quantities ≥ 0, and the trade price equals that
  update's bid or ask.
- **3.5** Randomness and price generation run in Wasm. A TypeScript
  generator behind a trivial Wasm call does not qualify. No realistic
  exchange or order-matching model is needed.
- **3.6** The Wasm producer is loaded and runs in a Web Worker. Where metrics
  are computed and how data moves between Wasm, the Worker and Angular is
  the candidate's choice ([ADR 0005](decisions/0005-metrics-aggregation.md)).
- **3.7** Generated prices are integer cents; calculated prices are rounded
  only for display.
- **3.8** The full event history is not kept.
- **3.9** The UI may refresh less often than data is produced, but every
  generated trade contributes to volume and VWAP.
- **3.10** The UI stays usable as the generation rate grows. No formal
  benchmark report is required.
- **3.11** Initialization errors are shown with a meaningful message.
- **3.12** Producer resources are released when the producer is replaced or
  no longer needed.

## §4 Unit tests

- **4.0** Unit tests are required and must be meaningful.
- **4.1** Metrics: the worked example, zero denominators, isolation between
  instruments.
- **4.2** Settings: validation, and the reset when settings are applied.
- **4.3** Run control: pause/resume, and rejection of results from a previous
  run.
- **4.4** Generator: requested batch sizes and valid generated values. Tests
  may use the source language's framework or run the compiled Wasm.
- **4.5** Tests use fixed inputs or controllable dependencies and never long
  real-time waits.
- **4.6** End-to-end tests are not required.

## §5 Submission and deployment

- **5.1** A GitHub repository with the Angular app, the Wasm source, the
  tests, and a README with build, run and test instructions. The
  development history is kept.
- **5.2** Automatic deployment to a hosting service: every push builds and
  redeploys the application with no manual step
  ([ADR 0002](decisions/0002-hosting-and-ci.md)).
- **5.3** Links to the repository and the live demo, both accessible to the
  interviewers.
- **5.4** The implementation can be changed during the interview, and a
  pushed change reaches the live demo automatically.
