#!/usr/bin/env node
import { pathToFileURL } from 'node:url';

// PreToolUse hook for the spec-reviewer subagent: Bash may only read git state
// and run the project's checks. Anything else is blocked (exit 2), and the
// reason goes back to the subagent on stderr.

const ALLOWED = [
  /^git (diff|log|show|status|merge-base|rev-parse|ls-files)( |$)/,
  /^bun run (test|lint|build)( |$)/,
  /^cargo (test|clippy|build)( |$)/,
  /^cargo fmt( .*)? --check( |$)/,
  /^wasm-pack (build|test)( |$)/,
  /^node scripts\/test-catalog\.mjs (check|list)$/,
];

// Shell operators that could chain, redirect or substitute another command.
const SHELL_META = /[;&|<>`\n\r]|\$\(/;

// git options that write files.
const WRITING_FLAGS = /(^| )--output(=| |$)/;

const HELP =
  'The spec-reviewer is read-only. Allowed in Bash: git diff/log/show/status/' +
  'merge-base/rev-parse/ls-files, bun run test|lint|build, cargo test|clippy|' +
  'build, cargo fmt --check, wasm-pack build|test, node scripts/test-catalog.mjs ' +
  'check|list. One command per call, no pipes, redirects or chaining; use ' +
  '--manifest-path instead of cd. Use Read/Grep/Glob to read files.';

export function isAllowed(rawCommand) {
  const command = String(rawCommand ?? '').trim();
  if (command === '') return { ok: false, reason: `Empty command. ${HELP}` };
  if (SHELL_META.test(command)) {
    return { ok: false, reason: `Shell operators are not allowed. ${HELP}` };
  }
  if (WRITING_FLAGS.test(command)) {
    return { ok: false, reason: `--output writes a file. ${HELP}` };
  }
  if (!ALLOWED.some((pattern) => pattern.test(command))) {
    return { ok: false, reason: `Command not on the allowlist. ${HELP}` };
  }
  return { ok: true, reason: '' };
}

async function main() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  let command;
  try {
    command = JSON.parse(input).tool_input.command;
  } catch {
    process.stderr.write(`Could not parse hook input. ${HELP}\n`);
    process.exit(2);
  }
  const { ok, reason } = isAllowed(command);
  if (!ok) {
    process.stderr.write(`${reason}\n`);
    process.exit(2);
  }
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
