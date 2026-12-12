# Findev: realtime market dashboard

A small Angular application with a live market dashboard and a settings page
for the data producer. Simulated market updates come from a Rust library
compiled to WebAssembly, which runs inside a Web Worker. The task is described
in [task-description.md](task-description.md).

```
Angular (main thread)  ⇄  Web Worker  ⇄  Rust/Wasm generator (generator/)
```

Design decisions are recorded in [docs/decisions/](docs/decisions/).

## Prerequisites

- [Bun](https://bun.sh) (the version is pinned in `package.json` →
  `packageManager`).
- [rustup](https://rustup.rs). The Rust toolchain, the `wasm32-unknown-unknown`
  target, rustfmt and clippy are installed automatically on first use from
  [generator/rust-toolchain.toml](generator/rust-toolchain.toml).

wasm-pack is a devDependency and comes with `bun install`.

## Commands

| Command | What it does |
|---|---|
| `bun install` | Install dependencies (CI uses `--frozen-lockfile`). |
| `bun run build:wasm` | Build the Wasm generator into `generator/pkg/` (wasm-pack). |
| `bun run start` | Build the Wasm generator, then serve the app at http://localhost:4200. |
| `bun run test` | Build the Wasm generator, then run the Angular unit tests (Vitest) once; three tests load the compiled module. `bun run test:watch` for watch mode (run `bun run build:wasm` first). |
| `cargo test` (in `generator/`) | Generator unit tests. |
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

## Deployment

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) checks
every pull request and every push to `main`: generator format, clippy and
tests; app lint, tests and production build. When both pass, the build is
uploaded to Cloudflare Pages: `main` goes to production, a pull request branch
to its own preview URL. See
[ADR 0002](docs/decisions/0002-hosting-and-ci.md).
