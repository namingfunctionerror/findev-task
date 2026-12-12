# 0007. Seed of each run's generator

- Status: Accepted
- Date: 2026-12-12

## Context
The Rust generator is deterministic: it takes a seed and owns all randomness
(ADR 0004, CLAUDE.md "Rust" rule 7). Every Apply creates a new generator, so
something has to pick its seed. Tests need a fixed seed.

## Options
1. **Fixed seed.** Reproducible, but every run shows the same market, which
   makes Apply look like a replay.
2. **`Date.now()`.** Different per run, but predictable and coarse; two runs
   in the same millisecond get the same seed.
3. **`crypto.getRandomValues` in the Worker, one per Apply.** (chosen) The
   Web Crypto API is built into browsers and Workers, needs no dependency and
   returns a uniform `u32`, exactly the type the generator takes.

## Decision
Option 3. The run controller gets the seed from an injected `nextSeed()`.
The Worker entry passes `crypto.getRandomValues(new Uint32Array(1))[0]`;
tests pass a counter.

## Consequences
- The Worker entry that wires `crypto.getRandomValues` is type-checked but not
  unit-tested; RUN-09 tests that each run takes a fresh seed from the injected
  source.
- Each Apply starts a different market.
- Picking a seed is the only randomness outside Rust; price evolution stays
  entirely in the generator.
- A run cannot be replayed from the UI. If that is ever needed, the seed can be
  added to the `running` status message.
