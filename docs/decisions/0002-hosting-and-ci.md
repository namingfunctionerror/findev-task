# 0002. Hosting and CI/CD

- Status: Accepted
- Date: 2026-12-11

## Context
The spec requires a live demo that every push rebuilds and redeploys
automatically, with no manual step, including pushes made during the
interview. The app is a single-page Angular app with two routes
(dashboard, settings) plus a Rust/Wasm generator that CI must build
(`generator/pkg/` is not committed). We work with feature branches and PRs
and want a separate demo for each PR before it is merged.

## Options
Hosting:
1. **GitHub Pages.** No extra account. It serves only existing files, so a
   reload on `/settings` returns 404. The workarounds are a `404.html` copy of
   `index.html`, hash routing, or a copy of `index.html` per route. PR previews
   need a `gh-pages` branch, a third-party action and a different base href
   for each preview; a root `404.html` would load the main build inside a
   preview.
2. **Cloudflare Pages.** (chosen) Falls back to `index.html` for unknown paths
   when the build has no `404.html`, so client routes work on reload. Every
   branch gets its own preview URL on a subdomain, so the base href is `/`
   everywhere. Free plan: unlimited static requests and bandwidth. Needs a
   Cloudflare account and two repository secrets. Named in the spec.
3. **Cloudflare Workers Static Assets.** Cloudflare's direction for new
   projects (`not_found_handling: "single-page-application"`, preview
   aliases). We need no server code, and Pages is simpler for a static site.
4. **Netlify.** Rejected: the free plan has 300 credits a month and a
   production deploy costs 15, about 20 deploys a month, after which sites
   are paused.
5. **Vercel.** Good previews and rewrites, but the free Hobby plan is for
   non-commercial use only.

Where to build:
- **Cloudflare's Git integration** builds on Cloudflare's machines: a second
  build environment (Rust, wasm-pack, bun) to maintain.
- **GitHub Actions + `wrangler pages deploy`.** (chosen) One pipeline builds,
  tests and uploads the result. Cloudflare only hosts.

## Decision
Cloudflare Pages, Direct Upload from GitHub Actions (`.github/workflows/ci.yml`):

- Triggers: every pull request and every push to `main`.
- `generator` job: `cargo fmt --check`, `cargo clippy -D warnings`,
  `cargo test`.
- `app` job: `bun install --frozen-lockfile`, Wasm build (wasm-pack),
  lint, `bun run test`, production build; it uploads `dist` as an artifact.
- `deploy` job runs only when both jobs pass: `main` goes to production
  (`findev-task.pages.dev`), a PR branch to its preview URL
  (`<branch-alias>.findev-task.pages.dev`, where Cloudflare lowercases the
  branch name, replaces `/` and other characters with `-`, and may truncate
  it). A single bot comment in the PR,
  updated on every push, links the branch preview and the latest deployment
  (the GitHub Deployment entry links only to the per-commit URL).
- `main` is protected by a ruleset: changes go through a PR, and CI must be
  green to merge.
- Tool versions are pinned: Rust in `generator/rust-toolchain.toml`, bun in
  `packageManager`, wasm-pack in `bun.lock`, Wrangler in the workflow, and
  third-party actions by commit SHA.

The spec's "each push … must redeploy" is implemented as: every push to a PR
branch redeploys that PR's preview, and every push to `main` (a merge)
redeploys production.

## Consequences
- No routing workarounds in the app or CI. The build must not contain a
  top-level `404.html` (CI checks this). A wildcard route still handles
  typos inside the app.
- An interview change is live in production after PR → green CI → merge,
  usually within a few minutes, and on its preview URL before merging.
- PRs from forks are checked but not deployed, because they get no secrets.
- Previews are not deleted when a PR closes. Cloudflare keeps old
  deployments; that is harmless here.
- The test-catalog check stays in the local pre-commit hook (`.local/` is
  gitignored), not in CI.
- `_headers` can set HTTP headers later (for example COOP/COEP) if the
  Worker ever needs `SharedArrayBuffer`.
