# Project rules for AI agents

All code, comments, commit messages, UI text and docs are in English.

## Stack
- Package manager and script runner: **bun**. Use `bun install` and
  `bun run <script>`; never npm, yarn or pnpm. The lockfile is `bun.lock`.
- `bun test` starts Bun's own test runner, not the Angular tests.
  Always run Angular tests with `bun run test`.
- Wasm generator: **Rust** + wasm-bindgen, source in `generator/`.

## Angular
@docs/ai/angular-best-practices.md

The import above is a vendored copy of Angular's official AI best practices
(update it manually). On top of it:
- Zoneless change detection, signals for state.
- The settings form uses Signal Forms. The form holds *draft* settings;
  only Apply turns them into *applied* settings.
- Strict TypeScript, no `any`.
- Add a dependency only with a stated reason (in the PR description).
- Inline templates and styles while each is at most 30 lines. When a template
  or its styles exceed 30 lines, move them to `*.html` / `*.css` files next to
  the component (paths relative to the TS file).

## Project structure (src/app)
- Folders by purpose, not by file type: `core/` is logic without UI
  (producer, metrics), each page has its own folder (`dashboard/`,
  `settings/`), and `shared/` holds what at least two pages use, or a
  design-system component (button, panel, table, formatting; see
  `docs/design-system.md`). No `components/`, `pipes/` or `services/` folders.
- Anything else that only one page uses lives in that page's folder; it moves
  to `shared/` when a second page needs it.
- One unit per folder once it has more than two files, or when it lives in
  `shared/`: `shared/panel/` holds `panel.ts`, `panel.css`, `panel.spec.ts`.
- A spec sits next to its file with the same name: `panel.ts` → `panel.spec.ts`.
- No `index.ts` barrels; import by direct path.

## Rust (generator/)
1. Simplest code that works. Optimize only with a measurement.
2. Borrow by default; no needless `.clone()`. Prefer `&[T]`/`&str` in signatures.
3. No `unwrap`/`expect`/`panic!` in shipping code; a panic in Wasm is an opaque trap. Validate inputs at the wasm-bindgen boundary and return `Result<_, JsError>`. Tests may unwrap.
4. Typed errors (`thiserror` or a small enum); never swallow an `Err`.
5. Keep the wasm-bindgen surface small: a thin `#[wasm_bindgen]` layer over plain Rust logic that is tested natively with `cargo test`.
6. Integer cents everywhere; no floats in price math. Checked or saturating arithmetic where overflow is possible.
7. Deterministic: seeded PRNG passed in, no global state, no system time inside logic.
8. One behavior per test, descriptive name, success and error paths.
9. `///` docs on every public item.
10. No `#[allow(...)]` without a comment explaining why.
11. Gate: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` must pass.

## Architecture invariants
Do not change these without the user's explicit approval.
- Data flow: Angular (main thread) ⇄ one Web Worker ⇄ Rust/Wasm generator.
- `ProducerService` is a root singleton and creates the single Worker once.
  Navigation never creates, restarts or terminates it.
- Randomness (seeded PRNG) and price evolution live only in Rust.
  No generator logic in TypeScript.
- The Worker owns the run controller (start / pause / resume) and the metric
  aggregates. Every generated trade updates volume and VWAP. No event history
  is kept: memory is O(instruments).
- Wasm → Worker: a flat `Int32Array`, 7 ints per update.
  Worker → Angular: periodic snapshots with one row per instrument, at a rate
  that does not depend on the generation rate (the rate itself is an ADR).
- Every message carries a `runId`. Apply increments it, and the main thread
  drops any message with a stale `runId`.
- Prices are integer cents everywhere; round only for display. A zero
  denominator shows an unavailable value (`—`); before any data: `—` and
  volume 0. The generator may keep the mid internally in integer
  micro-cents; every emitted price is integer cents (ADR 0004).
- Call `generator.free()` when a run is replaced and `worker.terminate()`
  when the producer is no longer needed.

## Decisions (ADR)
- A non-obvious decision is a choice with a real alternative that an
  interviewer could ask "why?" about: where metrics are computed, transport
  format, PRNG algorithm, snapshot rate, price model, and so on. Naming,
  formatting and anything the spec dictates are not.
- Never make such a decision alone. Present the options with a recommendation
  and wait for the user's choice.
- Then record it as a short ADR in `docs/decisions/NNNN-title.md`
  (Context, Options, Decision, Consequences).
- The PR description has a "Decisions" section linking every new ADR.

## Git and delivery
- Feature branches + PRs. Never commit directly to `main`.
- Never push or open a PR without the user's explicit "yes".
- Before changing code, read `docs/requirements.md`. If a change conflicts with
  it or with these rules, ask instead of silently "fixing" it.
- `generator/pkg/` (wasm-pack output: `.wasm`, JS glue, `.d.ts`) is generated.
  Never edit or commit it; CI builds it.
- Hosting: Cloudflare Pages (ADR 0002). CI deploys `main` to production and
  every PR branch to its preview URL.

## Development workflow

### 1. First run the tests
At the start of every session, before changing anything, run the full test suite:
- `bun run test` (Angular unit tests)
- `cargo test` (Wasm generator, in `generator/`)
Report the result (passed / failed / count). If anything is red, stop and report
it. Do not build new work on top of a failing suite.

### 2. Red/green TDD for every behavior change
1. **Red:** write the test first. Run it and confirm it fails *for the expected
   reason* (missing behavior, not a typo or a broken import).
2. **Green:** write the minimum code that makes it pass. No speculative features.
3. **Refactor** only while the suite is green, and re-run it afterwards.
Bug fixes follow the same loop: first a failing test that reproduces the bug.

### 3. Tests come from the spec
Every requirement in `docs/requirements.md` §4 gets at least one test, and the
worked example (10 @ $100, 30 @ $102) is a test verbatim. Name tests by behavior
("drops snapshots from a previous runId"), not by method name.

### 4. Tests are deterministic and fast
Fixed PRNG seed, fake timers, fake Worker. No real-time waits, no network,
no reliance on test order.

### 5. Never weaken a test to get green
Do not delete, skip (`.skip`, `xit`, `#[ignore]`), or loosen assertions to make
a test pass. If a test looks wrong, explain why and ask before changing it.

### 6. Done means proven
A task is done only when tests, lint and the production build
(`ng build` + the Wasm build) all pass. When reporting, show the commands run and
their results; never claim "should work" without running it.

### 7. Commit on green
Commit only with a green suite. A test and the code that makes it pass go in the
same commit (Conventional Commits, English).

### 8. Test catalog
- `test-catalog.md` describes every unit test in full, in English.
- Every test has a stable id: TS title starts with `[MET-01]`; Rust has
  `/// GEN-01: …` above `#[test]`. Prefixes: MET, SET, RUN, GEN, APP (app shell
  and routing), UI (shared components, formatting pipes and page UI).
  Never reuse or renumber an id; a deleted test's id is retired.
- The catalog entry is written in the same red/green step as the test.
  After any change to a test's code, re-read and update its entry.
- Only after the entry is actually reviewed, run
  `node scripts/test-catalog.mjs accept <ID>`.
  `accept --all` is not a way to silence the hook.
- `node scripts/test-catalog.mjs check` must pass before every commit. The
  pre-commit hook runs it once enabled with
  `git config core.hooksPath .githooks`. Never bypass it with `--no-verify`.
- The checker's own tests: `node --test scripts/test-catalog.test.mjs`.

## Before opening a PR
Work on a feature branch; never open a PR from `main`.

1. **Green first.** Tests, lint and build pass on the branch.
2. **Fresh review.** Launch the `spec-reviewer` subagent
   (`.claude/agents/spec-reviewer.md`) with only `base: main, mode: pr`.
   Do not describe the change, your intent, or what to look for: a reviewer
   that knows the story stops catching gaps. If that subagent type is not
   available (for example, a remote session working on a device folder),
   launch a fresh, non-fork general-purpose subagent, give it the body of
   `.claude/agents/spec-reviewer.md` verbatim plus the same input, and tell it
   it is read-only.
3. **Keep the report.** Save it to `.local/reviews/<branch>-<short-sha>.md`
   (`/` in the branch name becomes `-`).
4. **Fix and repeat.** Fix every Blocking item with red/green TDD, commit, and
   run the review again, at most 2 more rounds. If Blocking items remain, or
   you disagree with one, stop and ask the user. Never dismiss a finding
   silently.
5. **Open the PR only with 0 Blocking.** Fix each Should fix item or explain
   why not under "Disputed".
6. **Summarize in the PR description**, short, with the important parts
   highlighted:

   ```markdown
   ## Spec review
   > [!NOTE]
   > ✅ **0 blocking** · 1 should-fix (fixed) · 2 nits · 2 rounds

   | Requirement | Where | Tests |
   |---|---|---|
   | §1 VWAP, cumulative | `metrics.ts` | MET-01, MET-03 |

   > [!WARNING]
   > **Disputed:** reviewer suggested X; kept Y because …
   ```
   Add the `[!WARNING]` block only when something was disputed or left open.

Before the final submission, also run the reviewer with `mode: full`.
Also complete every "Pending verification" section in `docs/decisions/`
(`grep -l "Pending verification" docs/decisions/*.md`).
