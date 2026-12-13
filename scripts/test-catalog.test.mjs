// Tests for the test-catalog checker. Run: node --test scripts/test-catalog.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractTsTests, extractRustTests, parseCatalog, check, accept } from './test-catalog.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'test-catalog.mjs');

function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'tc-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  write(root, files);
  return root;
}

function write(root, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

const SPEC = `
describe('metrics', () => {
  it('[MET-01] computes the worked example', () => {
    expect(vwap([[10000, 10], [10200, 30]])).toBe(10150);
  });
});
`;

const CATALOG = `# Test catalog

## MET-01 — Worked example
File: [metrics.spec.ts](src/metrics.spec.ts)
Checks: VWAP = 10150.
`;

const problemsOf = (root) => check(root).map((p) => p.code);

// --- TypeScript extraction ---

test('extracts id, title and file from it() and test() calls, ignoring describe()', () => {
  const src = `
describe('[XXX-99] not a test', () => {
  it('[MET-01] first', () => { a(); });
  test("[MET-02] second", () => { b(); });
  it(\`[MET-03] third\`, () => { c(); });
});`;
  const tests = extractTsTests(src, 'src/a.spec.ts');
  assert.deepEqual(
    tests.map((t) => [t.id, t.title, t.file]),
    [
      ['MET-01', '[MET-01] first', 'src/a.spec.ts'],
      ['MET-02', '[MET-02] second', 'src/a.spec.ts'],
      ['MET-03', '[MET-03] third', 'src/a.spec.ts'],
    ],
  );
});

test('counts it.skip / it.only / test.each as tests', () => {
  const src = `
it.skip('[A-01] x', () => {});
it.only('[A-02] y', () => {});
test.each([[1]])('[A-03] z %i', (n) => {});`;
  assert.deepEqual(
    extractTsTests(src, 'f.spec.ts').map((t) => t.id),
    ['A-01', 'A-02', 'A-03'],
  );
});

test('reports a test without an id as id = null', () => {
  const tests = extractTsTests(`it('no id here', () => {});`, 'f.spec.ts');
  assert.equal(tests.length, 1);
  assert.equal(tests[0].id, null);
});

test('body capture is not fooled by brackets in strings, template literals, comments and regexes', () => {
  const src = `
it('[A-01] tricky', () => {
  const s = ')}"\\')';
  const t = \`)} \${ fn({ a: ')' }) } )\`;
  // ) } comment
  /* ) } block */
  const r = /\\)[}]/g;
  done();
});
it('[A-02] after', () => {});`;
  const tests = extractTsTests(src, 'f.spec.ts');
  assert.deepEqual(
    tests.map((t) => t.id),
    ['A-01', 'A-02'],
  );
  assert.match(tests[0].body, /done\(\);/);
  assert.doesNotMatch(tests[0].body, /A-02/);
});

test('hash ignores whitespace-only changes but not code changes', () => {
  const a = extractTsTests(`it('[A-01] x', () => { foo(1); });`, 'f.spec.ts')[0].hash;
  const b = extractTsTests(`it('[A-01] x',   () => {\n  foo(1);\n});`, 'f.spec.ts')[0].hash;
  const c = extractTsTests(`it('[A-01] x', () => { foo(2); });`, 'f.spec.ts')[0].hash;
  assert.equal(a, b);
  assert.notEqual(a, c);
});

// --- Rust extraction ---

test('extracts the id from a /// doc comment above #[test]', () => {
  const src = `
#[cfg(test)]
mod tests {
    use super::*;

    /// GEN-01: batch has the requested size
    #[test]
    fn batch_has_requested_size() {
        let s = "}";
        let c = '}';
        assert_eq!(gen(5).len(), 5);
    }

    /// GEN-02
    #[wasm_bindgen_test]
    fn values_are_valid<'a>() { check(); }

    #[test]
    fn no_id() {}
}`;
  const tests = extractRustTests(src, 'generator/src/lib.rs');
  assert.deepEqual(
    tests.map((t) => [t.id, t.title]),
    [
      ['GEN-01', 'batch_has_requested_size'],
      ['GEN-02', 'values_are_valid'],
      [null, 'no_id'],
    ],
  );
  assert.match(tests[0].body, /assert_eq!/);
  assert.doesNotMatch(tests[0].body, /check\(\)/);
});

test('ignores Rust files without tests', () => {
  assert.deepEqual(extractRustTests('pub fn add(a: i32) -> i32 { a }', 'src/lib.rs'), []);
});

// --- Catalog parsing ---

test('parses catalog entries with their File: path', () => {
  const entries = parseCatalog(`# T

## MET-01 — Worked example
File: [metrics.spec.ts](src/metrics.spec.ts)

## GEN-01: batch size
File: generator/src/lib.rs
`);
  assert.deepEqual(entries, [
    { id: 'MET-01', file: 'src/metrics.spec.ts' },
    { id: 'GEN-01', file: 'generator/src/lib.rs' },
  ]);
});

test('ignores headings inside fenced code blocks (the entry template)', () => {
  const md = [
    '# T',
    '```markdown',
    '## MET-01 — template',
    'File: [x](src/x.spec.ts)',
    '```',
    '~~~',
    '## MET-02 — template',
    '~~~',
    '## MET-03 — real',
    'File: src/y.spec.ts',
  ].join('\n');
  assert.deepEqual(parseCatalog(md), [{ id: 'MET-03', file: 'src/y.spec.ts' }]);
});

// --- check / accept ---

test('an empty project passes', () => {
  assert.deepEqual(problemsOf(repo({ 'README.md': '# x' })), []);
});

test('a test without an id is a problem', () => {
  const root = repo({ 'src/a.spec.ts': `it('no id', () => {});`, 'test-catalog.md': '# T\n' });
  assert.deepEqual(problemsOf(root), ['missing-id']);
});

test('duplicate ids are a problem', () => {
  const root = repo({
    'src/a.spec.ts': `it('[A-01] x', () => {});`,
    'src/b.spec.ts': `it('[A-01] y', () => {});`,
    'test-catalog.md': '# T\n\n## A-01 — x\nFile: src/a.spec.ts\n',
  });
  assert.ok(problemsOf(root).includes('duplicate-id'));
});

test('a missing catalog file is a problem when tests exist', () => {
  const root = repo({ 'src/metrics.spec.ts': SPEC });
  assert.deepEqual(problemsOf(root), ['no-catalog']);
});

test('a test with no catalog entry is a problem', () => {
  const root = repo({ 'src/metrics.spec.ts': SPEC, 'test-catalog.md': '# T\n' });
  assert.deepEqual(problemsOf(root), ['no-entry']);
});

test('a catalog entry with no test is a problem', () => {
  const root = repo({
    'test-catalog.md': CATALOG,
    'src/other.spec.ts': '',
  });
  assert.deepEqual(problemsOf(root), ['orphan-entry']);
});

test('a catalog entry pointing to the wrong file is a problem', () => {
  const root = repo({
    'src/metrics.spec.ts': SPEC,
    'test-catalog.md': CATALOG.replace('(src/metrics.spec.ts)', '(src/wrong.spec.ts)'),
  });
  accept(root, ['MET-01']);
  assert.deepEqual(problemsOf(root), ['wrong-file']);
});

test('a new entry must be accepted before it passes', () => {
  const root = repo({ 'src/metrics.spec.ts': SPEC, 'test-catalog.md': CATALOG });
  assert.deepEqual(problemsOf(root), ['not-reviewed']);
  accept(root, ['MET-01']);
  assert.deepEqual(problemsOf(root), []);
});

test('changing a test body after accept makes the entry stale', () => {
  const root = repo({ 'src/metrics.spec.ts': SPEC, 'test-catalog.md': CATALOG });
  accept(root, ['MET-01']);
  write(root, { 'src/metrics.spec.ts': SPEC.replace('10150', '10151') });
  assert.deepEqual(problemsOf(root), ['stale-entry']);
  accept(root, ['MET-01']);
  assert.deepEqual(problemsOf(root), []);
});

test('accept refuses an id without a catalog entry', () => {
  const root = repo({ 'src/metrics.spec.ts': SPEC, 'test-catalog.md': '# T\n' });
  assert.throws(() => accept(root, ['MET-01']), /no catalog entry/);
});

test('accept refuses an id that is not in the code', () => {
  const root = repo({ 'src/metrics.spec.ts': SPEC, 'test-catalog.md': CATALOG });
  assert.throws(() => accept(root, ['MET-99']), /not found in tests/);
});

test('accept prunes lock entries of deleted tests', () => {
  const root = repo({ 'src/metrics.spec.ts': SPEC, 'test-catalog.md': CATALOG });
  accept(root, ['MET-01']);
  write(root, { 'src/metrics.spec.ts': '', 'test-catalog.md': '# T\n' });
  accept(root, []);
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'test-catalog.lock.json'), 'utf8')), {});
});

test('git-ignored files (node_modules) are not scanned', () => {
  const root = repo({
    '.gitignore': 'node_modules/\n',
    'node_modules/pkg/x.spec.ts': `it('no id', () => {});`,
  });
  assert.deepEqual(problemsOf(root), []);
});

// --- CLI ---

test('CLI exits 1 and lists problems, exits 0 when clean', () => {
  const root = repo({ 'src/metrics.spec.ts': SPEC, 'test-catalog.md': CATALOG });
  const red = spawnSync('node', [SCRIPT, 'check'], { cwd: root, encoding: 'utf8' });
  assert.equal(red.status, 1);
  assert.match(red.stderr, /MET-01/);

  const acc = spawnSync('node', [SCRIPT, 'accept', 'MET-01'], { cwd: root, encoding: 'utf8' });
  assert.equal(acc.status, 0, acc.stderr);

  const green = spawnSync('node', [SCRIPT, 'check'], { cwd: root, encoding: 'utf8' });
  assert.equal(green.status, 0, green.stderr);
});
