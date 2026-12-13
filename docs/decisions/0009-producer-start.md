# 0009. Start the producer when the application starts

- Status: Accepted
- Date: 2026-12-12

## Context
`ProducerService` is a root singleton that creates the single Worker and, right
after that, sends `apply` with the default settings (ADR 0008). Something has to
create the service. The spec says the application starts with the defaults and
that navigation must preserve the run (docs/requirements.md §2). A person may open
any page first, for example `/settings` from a direct link.

## Options
1. **Lazily, on the first `inject(ProducerService)`.** No extra wiring, but the
   moment the run starts depends on which page injects the service first. If a
   page stops injecting it, the producer silently starts later or not at all.
2. **Eagerly, with `provideAppInitializer` in `app.config.ts`.** (chosen) One
   line of wiring; the run starts at bootstrap, whatever page is opened.

## Decision
Option 2. `app.config.ts` registers `provideAppInitializer(() => { inject(ProducerService); })`.
The initializer does not wait for the Worker: rendering is not blocked, and the
dashboard shows the `starting` status until the first message arrives.

## Consequences
- Data accumulates from bootstrap, on every page; pages only read the service.
- The Worker and the Wasm download start before the first page renders, even
  on the settings page, where the data is not shown yet.
- Tests: APP-07 (the producer starts at bootstrap), APP-08 (navigation creates
  no other Worker), APP-09 (navigation keeps the paused state and the values).
