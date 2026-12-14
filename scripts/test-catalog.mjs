#!/usr/bin/env node
// Keeps test-catalog.md in sync with the test code. Run by the pre-commit hook
// in .githooks/ (enable once with `git config core.hooksPath .githooks`).
//
//   node scripts/test-catalog.mjs check            # run all checks (used by the pre-commit hook)
//   node scripts/test-catalog.mjs accept MET-01 …  # mark entries as reviewed against the current test code
//   node scripts/test-catalog.mjs accept --all     # same, for every test that has an entry
//   node scripts/test-catalog.mjs list             # print every test id with its file
//
// Level 1 (structure): every test has a unique id, every id has exactly one catalog entry,
//   no entry is orphaned, and each entry's File: matches where the test really lives.
// Level 2 (freshness): the lock file stores a hash of each test's code as of the last review.
//   A new test, or a test whose code changed since then, fails until its entry is reviewed
//   and accepted again.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CATALOG_FILE = 'test-catalog.md';
export const LOCK_FILE = 'test-catalog.lock.json';

const ID = '[A-Z][A-Z0-9]{0,5}-\\d{2,4}';
const TS_TEST_FILE = /\.(spec|test)\.ts$/;
const RUST_FILE = /\.rs$/;

const hash = (text) =>
  createHash('sha256').update(text.replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 16);

// ---------------------------------------------------------------------------
// Masking: replace comment text with spaces and string/regex contents with 'x',
// keeping offsets intact, so brackets can be matched with a plain counter.
// ---------------------------------------------------------------------------

const REGEX_PREFIX_CHARS = new Set('(,=:[!&|?{};+-*%<>~^'.split(''));
const REGEX_PREFIX_WORDS =
  /(?:^|[^\w$])(return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/;

function maskTs(src) {
  const out = src.split('');
  const blank = (from, to, ch) => {
    for (let k = from; k < to; k++) if (out[k] !== '\n') out[k] = ch;
  };
  const prevSignificant = (i) => {
    let k = i - 1;
    while (k >= 0 && /\s/.test(out[k])) k--;
    return k;
  };
  // Each element is the brace depth inside a `${ … }` of a template literal.
  const templateDepths = [];
  let i = 0;

  const scanTemplate = () => {
    // i points just after an opening backtick or a closing `}` of `${ … }`.
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') {
        blank(i, i + 2, 'x');
        i += 2;
        continue;
      }
      if (c === '`') {
        i++;
        return;
      }
      if (c === '$' && src[i + 1] === '{') {
        templateDepths.push(0);
        i += 2;
        return;
      }
      blank(i, i + 1, 'x');
      i++;
    }
  };

  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      const end = src.indexOf('\n', i);
      const stop = end === -1 ? src.length : end;
      blank(i, stop, ' ');
      i = stop;
    } else if (c === '/' && n === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? src.length : end + 2;
      blank(i, stop, ' ');
      i = stop;
    } else if (c === "'" || c === '"') {
      let k = i + 1;
      while (k < src.length && src[k] !== c && src[k] !== '\n') k += src[k] === '\\' ? 2 : 1;
      blank(i + 1, k, 'x');
      i = k + 1;
    } else if (c === '`') {
      i++;
      scanTemplate();
    } else if (c === '{' && templateDepths.length) {
      templateDepths[templateDepths.length - 1]++;
      i++;
    } else if (
      c === '}' &&
      templateDepths.length &&
      templateDepths[templateDepths.length - 1] === 0
    ) {
      templateDepths.pop();
      i++;
      scanTemplate();
    } else if (c === '}' && templateDepths.length) {
      templateDepths[templateDepths.length - 1]--;
      i++;
    } else if (c === '/') {
      const p = prevSignificant(i);
      const isRegex =
        p < 0 ||
        REGEX_PREFIX_CHARS.has(out[p]) ||
        REGEX_PREFIX_WORDS.test(src.slice(Math.max(0, p - 10), p + 1));
      if (!isRegex) {
        i++;
        continue;
      }
      let k = i + 1;
      let inClass = false;
      while (k < src.length && src[k] !== '\n') {
        if (src[k] === '\\') {
          k += 2;
          continue;
        }
        if (src[k] === '[') inClass = true;
        else if (src[k] === ']') inClass = false;
        else if (src[k] === '/' && !inClass) break;
        k++;
      }
      blank(i + 1, k, 'x');
      i = k + 1;
    } else {
      i++;
    }
  }
  return out.join('');
}

function maskRust(src) {
  const out = src.split('');
  const blank = (from, to, ch) => {
    for (let k = from; k < to; k++) if (out[k] !== '\n') out[k] = ch;
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      const end = src.indexOf('\n', i);
      const stop = end === -1 ? src.length : end;
      blank(i, stop, ' ');
      i = stop;
    } else if (c === '/' && n === '*') {
      let depth = 1;
      let k = i + 2;
      while (k < src.length && depth > 0) {
        if (src[k] === '/' && src[k + 1] === '*') {
          depth++;
          k += 2;
        } else if (src[k] === '*' && src[k + 1] === '/') {
          depth--;
          k += 2;
        } else k++;
      }
      blank(i, k, ' ');
      i = k;
    } else if (c === 'r' && /^r#*"/.test(src.slice(i, i + 260)) && !/[\w]/.test(src[i - 1] ?? '')) {
      const hashes = src.slice(i + 1).match(/^#*/)[0];
      const open = i + 1 + hashes.length; // the opening quote
      const close = src.indexOf('"' + hashes, open + 1);
      const stop = close === -1 ? src.length : close;
      blank(open + 1, stop, 'x');
      i = stop + 1 + hashes.length;
    } else if (c === '"') {
      let k = i + 1;
      while (k < src.length && src[k] !== '"') k += src[k] === '\\' ? 2 : 1;
      blank(i + 1, k, 'x');
      i = k + 1;
    } else if (c === "'") {
      // Char literal ('x', '\n', '\u{1F600}', 'é') or a lifetime ('a).
      const m = src.slice(i).match(/^'(\\u\{[0-9a-fA-F]+\}|\\.|[^\\'\n])'/u);
      if (m) {
        blank(i + 1, i + m[0].length - 1, 'x');
        i += m[0].length;
      } else {
        i++;
      }
    } else {
      i++;
    }
  }
  return out.join('');
}

function matchClose(masked, openIdx) {
  const open = masked[openIdx];
  const close = { '(': ')', '{': '}', '[': ']' }[open];
  let depth = 0;
  for (let k = openIdx; k < masked.length; k++) {
    if (masked[k] === open) depth++;
    else if (masked[k] === close && --depth === 0) return k;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

export function extractTsTests(src, file) {
  const masked = maskTs(src);
  const tests = [];
  const call = /(?<![\w$.])(?:it|test|xit|fit|xtest)((?:\s*\.\s*\w+)*)\s*\(/g;
  let m;
  while ((m = call.exec(masked))) {
    let openIdx = m.index + m[0].length - 1;
    if (/\beach\b/.test(m[1])) {
      // test.each(table)('title', fn): skip the table, the title is in the next call.
      const tableEnd = matchClose(masked, openIdx);
      const next = masked.slice(tableEnd + 1).match(/^\s*\(/);
      if (tableEnd < 0 || !next) continue;
      openIdx = tableEnd + next[0].length;
    }
    const closeIdx = matchClose(masked, openIdx);
    if (closeIdx < 0) continue;
    const argStart = openIdx + 1 + masked.slice(openIdx + 1).match(/^\s*/)[0].length;
    const quote = src[argStart];
    if (quote !== "'" && quote !== '"' && quote !== '`') continue;
    const titleEnd = masked.indexOf(quote, argStart + 1);
    const title = src.slice(argStart + 1, titleEnd);
    const id = title.match(new RegExp(`^\\[(${ID})\\]`))?.[1] ?? null;
    const body = src.slice(m.index, closeIdx + 1);
    tests.push({ id, title, file, line: lineOf(src, m.index), body, hash: hash(body) });
    call.lastIndex = closeIdx + 1;
  }
  return tests;
}

export function extractRustTests(src, file) {
  const masked = maskRust(src);
  const tests = [];
  const attr = /#\[\s*(?:test|wasm_bindgen_test|[\w:]+::test)\s*\]/g;
  const lines = src.split('\n');
  let m;
  while ((m = attr.exec(masked))) {
    // Look upwards through attributes and doc comments for an id.
    let id = null;
    for (let ln = lineOf(src, m.index) - 2; ln >= 0; ln--) {
      const text = lines[ln].trim();
      const doc = text.match(new RegExp(`^///\\s*\\[?(${ID})\\b`));
      if (doc) {
        id = doc[1];
        break;
      }
      if (!(text.startsWith('///') || text.startsWith('#['))) break;
    }
    const fn = /\bfn\s+(\w+)/g;
    fn.lastIndex = m.index;
    const f = fn.exec(masked);
    if (!f) continue;
    const openIdx = masked.indexOf('{', f.index);
    const closeIdx = matchClose(masked, openIdx);
    if (openIdx < 0 || closeIdx < 0) continue;
    const body = src.slice(f.index, closeIdx + 1);
    tests.push({ id, title: f[1], file, line: lineOf(src, f.index), body, hash: hash(body) });
    attr.lastIndex = closeIdx + 1;
  }
  return tests;
}

export function parseCatalog(md) {
  const entries = [];
  let current = null;
  let fence = null; // the ``` or ~~~ that opened the current code block
  for (const line of md.split('\n')) {
    const marker = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (marker && (!fence || (marker[0] === fence[0] && marker.length >= fence.length))) {
      fence = fence ? null : marker;
      continue;
    }
    if (fence) continue;
    const heading = line.match(new RegExp(`^#{2,3}\\s+\\[?(${ID})\\b`));
    if (heading) {
      current = { id: heading[1], file: null };
      entries.push(current);
      continue;
    }
    if (/^#{1,3}\s/.test(line)) {
      current = null;
      continue;
    }
    const file =
      current && !current.file && line.match(/^File:\s*(?:\[[^\]]*\]\(([^)\s]+)\)|`?([^\s`]+)`?)/);
    if (file) current.file = normalizePath(file[1] ?? file[2]);
  }
  return entries;
}

const normalizePath = (p) => p.replace(/#.*$/, '').replace(/^\.\//, '');
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

// ---------------------------------------------------------------------------
// Project scan, check and accept
// ---------------------------------------------------------------------------

function listFiles(root) {
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    {
      cwd: root,
      encoding: 'utf8',
    },
  );
  return [...new Set(out.split('\0').filter(Boolean))]
    .filter((f) => existsSync(join(root, f)))
    .sort();
}

export function collectTests(root) {
  const tests = [];
  for (const file of listFiles(root)) {
    if (TS_TEST_FILE.test(file))
      tests.push(...extractTsTests(readFileSync(join(root, file), 'utf8'), file));
    else if (RUST_FILE.test(file))
      tests.push(...extractRustTests(readFileSync(join(root, file), 'utf8'), file));
  }
  return tests;
}

const readLock = (root) => {
  const path = join(root, LOCK_FILE);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
};

const readCatalog = (root) => {
  const path = join(root, CATALOG_FILE);
  return existsSync(path) ? parseCatalog(readFileSync(path, 'utf8')) : null;
};

export function check(root) {
  const tests = collectTests(root);
  const catalog = readCatalog(root);
  const problems = [];
  const add = (code, id, message) => problems.push({ code, id, message });

  if (!catalog) {
    if (tests.length)
      add('no-catalog', null, `${CATALOG_FILE} is missing but ${tests.length} test(s) exist`);
    return problems;
  }

  const byId = new Map();
  for (const t of tests) {
    if (!t.id) {
      add('missing-id', null, `${t.file}:${t.line} test "${t.title}" has no id`);
      continue;
    }
    if (byId.has(t.id)) {
      const first = byId.get(t.id);
      add(
        'duplicate-id',
        t.id,
        `${t.id} is used by ${first.file}:${first.line} and ${t.file}:${t.line}`,
      );
      continue;
    }
    byId.set(t.id, t);
  }

  const entries = new Map();
  for (const e of catalog) {
    if (entries.has(e.id)) add('duplicate-entry', e.id, `${e.id} has more than one catalog entry`);
    else entries.set(e.id, e);
  }

  const lock = readLock(root);
  for (const [id, t] of byId) {
    const e = entries.get(id);
    if (!e) {
      add('no-entry', id, `${id} (${t.file}:${t.line}) has no entry in ${CATALOG_FILE}`);
      continue;
    }
    if (!e.file) add('no-file', id, `${id} entry has no "File:" line (expected ${t.file})`);
    else if (e.file !== t.file)
      add('wrong-file', id, `${id} entry says File: ${e.file}, but the test is in ${t.file}`);
    if (!(id in lock))
      add('not-reviewed', id, `${id} entry was never accepted against the test code`);
    else if (lock[id] !== t.hash)
      add('stale-entry', id, `${id} test code changed since its entry was last reviewed`);
  }
  for (const id of entries.keys()) {
    if (!byId.has(id)) add('orphan-entry', id, `${id} has a catalog entry but no test`);
  }
  return problems;
}

export function accept(root, ids, { all = false } = {}) {
  const tests = collectTests(root);
  const byId = new Map(tests.filter((t) => t.id).map((t) => [t.id, t]));
  const entries = new Set((readCatalog(root) ?? []).map((e) => e.id));
  const targets = all ? [...byId.keys()].filter((id) => entries.has(id)) : ids;

  for (const id of targets) {
    if (!byId.has(id)) throw new Error(`${id}: not found in tests`);
    if (!entries.has(id))
      throw new Error(`${id}: no catalog entry in ${CATALOG_FILE}; write it first`);
  }
  const lock = readLock(root);
  for (const id of targets) lock[id] = byId.get(id).hash;
  const pruned = Object.fromEntries(
    Object.keys(lock)
      .filter((id) => byId.has(id))
      .sort()
      .map((id) => [id, lock[id]]),
  );
  writeFileSync(join(root, LOCK_FILE), JSON.stringify(pruned, null, 2) + '\n');
  return targets;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function main(argv) {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const [cmd = 'check', ...args] = argv;

  if (cmd === 'check') {
    const problems = check(root);
    if (!problems.length) {
      console.log(`test-catalog: OK (${collectTests(root).length} tests)`);
      return 0;
    }
    console.error(`test-catalog: ${problems.length} problem(s)\n`);
    for (const p of problems) console.error(`  [${p.code}] ${p.message}`);
    console.error(
      `\nUpdate ${CATALOG_FILE}, then mark reviewed entries with:\n` +
        `  node scripts/test-catalog.mjs accept <ID> [<ID> …]`,
    );
    return 1;
  }
  if (cmd === 'accept') {
    const all = args.includes('--all');
    const ids = args.filter((a) => a !== '--all');
    if (!all && !ids.length) {
      console.error('accept: give one or more ids, or --all');
      return 2;
    }
    try {
      const done = accept(root, ids, { all });
      console.log(`test-catalog: accepted ${done.join(', ') || 'nothing'}`);
      return 0;
    } catch (e) {
      console.error(`accept: ${e.message}`);
      return 1;
    }
  }
  if (cmd === 'list') {
    for (const t of collectTests(root))
      console.log(`${t.id ?? '(no id)'}\t${t.file}:${t.line}\t${t.title}`);
    return 0;
  }
  console.error(`unknown command: ${cmd} (use check | accept | list)`);
  return 2;
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  process.exitCode = main(process.argv.slice(2));
}
