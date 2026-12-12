# 0003. Tooling: unit tests, lint and Wasm loading

- Status: Accepted
- Date: 2026-12-11

## Context
The project needs a unit-test runner for Angular, a linter that understands
Angular templates, and a way to build the Rust generator into Wasm and load
it inside a Web Worker. The app is built with Angular 22's application
builder (`@angular/build:application`, esbuild).

## Options
Unit tests:
1. **Vitest via `@angular/build:unit-test`.** (chosen) The Angular 22 default
   for new projects; fast, runs in jsdom, supports fake timers.
2. **Karma + Jasmine.** The old default; Karma is deprecated.
3. **Jest.** Needs a third-party preset and its own build pipeline.

Lint:
1. **angular-eslint.** (chosen) The official Angular linter, with rules for
   inline templates and accessibility checks.
2. **Biome.** Fast, but has no Angular template rules.
3. **oxlint.** Fast, but has no Angular template rules either.

Wasm build and loading:
1. **`wasm-pack --target web`; the `.wasm` is copied as an Angular asset and
   loaded explicitly in the Worker.** (chosen) The generated JS glue exports
   an `init` function; the Worker calls
   `init({ module_or_path: '/wasm/generator_bg.wasm' })`.
2. **`wasm-pack --target bundler`.** The glue imports the `.wasm` file as an
   ES module, which Angular's esbuild builder does not support reliably.

## Decision
- Unit tests: Vitest through `ng test` (`bun run test`).
- Lint: angular-eslint through `ng lint` (`bun run lint`).
- Wasm: `bun run build:wasm` runs `wasm-pack build --target web --release`
  inside `generator/` (so rustup uses `generator/rust-toolchain.toml`) and
  writes `generator/pkg/` (not committed). `angular.json` copies
  `generator/pkg/generator_bg.wasm` to `/wasm/` in the build output.
  wasm-pack is a pinned devDependency, so `bun.lock` fixes its version.

## Consequences
- The Angular builder does not emit the `.wasm` file that wasm-bindgen
  references with `new URL(..., import.meta.url)`, so the Worker must pass the
  asset URL to `init` explicitly.
- The Wasm must be built before `ng build` and `ng serve`: `bun run build`
  and `bun run start` build it first. `bun run test` builds it too, because unit tests
  load the compiled module (they check `updateStride()` against the
  TypeScript `UPDATE_STRIDE` and the JavaScript errors of the `Producer`); incremental cargo builds keep this to a few
  seconds. `bun run test:watch` does not rebuild it. `bun run build:app` is `ng build` alone,
  for when `generator/pkg/` is already up to date. Without the Wasm,
  `ng build` still succeeds but ships no `.wasm`, so CI checks that
  `wasm/generator_bg.wasm` is in the build output.
- wasm-pack's npm package downloads its binary in a postinstall script, so it
  is the only entry in `trustedDependencies`; other install scripts stay
  blocked.
- Formatting: Prettier (from the Angular template). `bun run lint` also runs
  `prettier --check .`, so CI fails on unformatted code; `bun run format`
  fixes it. Markdown and the Rust crate are excluded (`.prettierignore`);
  Rust is formatted by `cargo fmt`.
- `bun test` is Bun's own runner, not the Angular tests; always use
  `bun run test`.
