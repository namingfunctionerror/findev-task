// Tests for the spec-reviewer Bash guard.
// Run: node --test .claude/hooks/reviewer-bash-guard.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAllowed } from './reviewer-bash-guard.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'reviewer-bash-guard.mjs');

const allowed = [
  'git diff main...HEAD',
  'git diff --stat main...HEAD',
  'git log --oneline main..HEAD',
  'git show HEAD~1:src/app/metrics.ts',
  'git status --short',
  'git merge-base main HEAD',
  'git rev-parse --abbrev-ref HEAD',
  'git ls-files',
  'bun run test',
  'bun run test -- --watch=false',
  'bun run lint',
  'bun run build',
  'cargo test --manifest-path generator/Cargo.toml',
  'cargo clippy --manifest-path generator/Cargo.toml -- -D warnings',
  'cargo fmt --check --manifest-path generator/Cargo.toml',
  'cargo build --manifest-path generator/Cargo.toml',
  'wasm-pack build generator --target web',
  'wasm-pack test --node generator',
  'node scripts/test-catalog.mjs check',
  'node scripts/test-catalog.mjs list',
  '  git status  ',
];

const blocked = [
  // writes or destroys state
  'git commit -m "x"',
  'git push origin HEAD',
  'git checkout main',
  'git reset --hard',
  'git stash',
  'git branch -D feature',
  'git diff --output=patch.diff main...HEAD',
  'git log --output=log.txt',
  'cargo fmt --manifest-path generator/Cargo.toml',
  'node scripts/test-catalog.mjs accept MET-01',
  'node scripts/test-catalog.mjs accept --all',
  'rm -rf src',
  'sed -i s/a/b/ src/app/metrics.ts',
  'bun install',
  'bun run format',
  // shell composition could smuggle in anything
  'git status; rm -rf src',
  'git status && rm -rf src',
  'git status || true',
  'git diff main...HEAD > out.diff',
  'git diff main...HEAD | tee out.diff',
  'git log $(rm -rf src)',
  'git log `rm -rf src`',
  'git status\nrm -rf src',
  'bun run test & rm -rf src',
  '',
];

for (const command of allowed) {
  test(`allows: ${JSON.stringify(command)}`, () => {
    assert.equal(isAllowed(command).ok, true);
  });
}

for (const command of blocked) {
  test(`blocks: ${JSON.stringify(command)}`, () => {
    const result = isAllowed(command);
    assert.equal(result.ok, false);
    assert.ok(result.reason.length > 0);
  });
}

function runHook(command) {
  return spawnSync('node', [SCRIPT], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }),
    encoding: 'utf8',
  });
}

test('hook exits 0 for an allowed command', () => {
  assert.equal(runHook('git status').status, 0);
});

test('hook exits 2 with a reason on stderr for a blocked command', () => {
  const result = runHook('git push');
  assert.equal(result.status, 2);
  assert.match(result.stderr, /read-only/);
});

test('hook exits 2 on malformed input instead of allowing it', () => {
  const result = spawnSync('node', [SCRIPT], { input: 'not json', encoding: 'utf8' });
  assert.equal(result.status, 2);
});
