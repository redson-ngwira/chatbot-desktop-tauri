#!/usr/bin/env node
// Zero-dependency file-size ratchet. See docs/file-size-guidelines/map.md.
//
// Walks:
//   src/code-mode/**/*.{ts,tsx,css} (F2+ onward; extended per-folder per P6)
//   src/runtime/**/*.{ts,tsx,css}, src/host/**/*.{ts,tsx,css} (P6, Folder 16b)
//   src-tauri/src/api/**/*.rs (P6, Folder 16b)
//   (src/code-next retired 2026-12-07: walk + its EXCEPTIONS removed, tree gone)
//   src-tauri/src/agent/**/*.rs (agent rebuild 2026-12-08; was src/code)
//   src-tauri/src/terminal/**/*.rs, src-tauri/src/preview/**/*.rs
//   crates/*/src/**/*.rs
//
// Budgets (hard, lines per file):
//   pure .ts            <= 300
//   .tsx                <= 300  (warn > 250: component target)
//   hooks               <= 300  (path contains /hooks/ or basename starts with "use")
//   CSS                 <= 400  (incl. styles/features/*.css)
//   styles/features.css <= 20   (barrel only; grandfathered below, see EXCEPTIONS)
//   Rust .rs            <= 450
//
// Ratchet: a file listed in EXCEPTIONS passes while it stays at or below its
// recorded baseline, and fails as soon as it grows past that baseline (+0).
// A file with no exception fails as soon as it exceeds its budget.
// Exit 1 only on such a hard breach; warnings and stale exceptions exit 0.

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const BUDGETS = {
  ts: 300,
  tsx: 300,
  tsxWarn: 250,
  hook: 300,
  css: 400,
  cssBarrel: 20,
  rust: 450,
};

// Baseline exceptions: shrink-only, dated, per file. `lines` is the recorded
// baseline: the file may shrink freely but must not grow past it. Remove an
// entry once the file is back within budget.
//
// 2026-12-07 (Folder 16b, P6 extension): the ten `src/code-next/*` baselines
// recorded 2026-12-06 are REMOVED — that tree is retired and gone, so every
// entry was stale ("excepted file not found" warnings). New roots measured
// with `wc -l` the same day need NO baselines: src/runtime/** max 295 (pure
// .ts, budget 300), src/host/** max 197 (CSS 400 / tsx 300), src-tauri/src/api/**
// max 334 (Rust 450). No pre-existing platform file was over budget, so no
// 2026-12-07 baselines were added — adding one would have raised nothing and
// grandfathered nothing that exists.
// 2026-12-08 (agent rebuild walk fix): two pre-existing agent test suites
// exceed the 450 Rust budget; shrink-only baselines at their measured size
// (split by topic when next touched). All production agent files <= 450.
const EXCEPTIONS = {
  'src-tauri/src/agent/tickets/tests.rs': { lines: 813, date: '2026-12-08', reason: 'ticket/turn test suite predates agent walk; split by topic when next touched' },
  'src-tauri/src/agent/turns/tests.rs': { lines: 466, date: '2026-12-08', reason: 'turn-loop test suite predates agent walk; split by topic when next touched' },
};

const SKIP_DIRS = new Set(['node_modules', '.git']);

function walk(dir, extensions, out) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name), extensions, out);
    } else if (entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext))) {
      out.push(dir.startsWith(repoRoot) ? join(dir, entry.name) : resolve(dir, entry.name));
    }
  }
}

function toPosix(p) {
  return relative(repoRoot, p).split(sep).join('/');
}

function countLines(file) {
  const content = readFileSync(file, 'utf8');
  if (content.length === 0) return 0;
  // Equals `wc -l` for newline-terminated files; a final unterminated line
  // still counts as a line.
  return content.split('\n').length - (content.endsWith('\n') ? 1 : 0);
}

function classify(rel) {
  const base = rel.slice(rel.lastIndexOf('/') + 1);
  if (rel.endsWith('.rs')) return { category: 'rust', budget: BUDGETS.rust };
  if (rel.endsWith('.css')) {
    if (rel.endsWith('/styles/features.css') || rel === 'styles/features.css') {
      return { category: 'css-barrel', budget: BUDGETS.cssBarrel };
    }
    return { category: 'css', budget: BUDGETS.css };
  }
  if (rel.includes('/hooks/') || base.startsWith('use')) {
    return { category: 'hook', budget: BUDGETS.hook };
  }
  if (rel.endsWith('.tsx')) return { category: 'tsx', budget: BUDGETS.tsx };
  return { category: 'ts', budget: BUDGETS.ts };
}

function collectFiles() {
  const files = [];
  walk(join(repoRoot, 'src/code-mode'), ['.ts', '.tsx', '.css'], files);
  walk(join(repoRoot, 'src/runtime'), ['.ts', '.tsx', '.css'], files);
  walk(join(repoRoot, 'src/host'), ['.ts', '.tsx', '.css'], files);
  walk(join(repoRoot, 'src-tauri/src/api'), ['.rs'], files);
  walk(join(repoRoot, 'src-tauri/src/agent'), ['.rs'], files);
  walk(join(repoRoot, 'src-tauri/src/terminal'), ['.rs'], files);
  walk(join(repoRoot, 'src-tauri/src/preview'), ['.rs'], files);
  const crates = [];
  walk(join(repoRoot, 'crates'), ['.rs'], crates);
  // crates/*/src/**/*.rs only
  for (const f of crates) {
    if (/^crates\/[^/]+\/src\//.test(toPosix(f))) files.push(f);
  }
  return [...new Set(files)].sort((a, b) => toPosix(a).localeCompare(toPosix(b)));
}

function printTable(title, rows) {
  console.log(`\n${title}`);
  if (rows.length === 0) {
    console.log('  (none)');
    return;
  }
  const headers = ['Status', 'Lines', 'Budget', 'Category', 'File', 'Note'];
  const body = rows.map((r) => [r.status, String(r.lines), String(r.budget), r.category, r.file, r.note]);
  const widths = headers.map((h, i) => Math.max(h.length, ...body.map((r) => r[i].length)));
  const fmt = (cols) => '  ' + cols.map((c, i) => (i === cols.length - 1 ? c : c.padEnd(widths[i]))).join('  ');
  console.log(fmt(headers));
  console.log(fmt(headers.map((h) => '-'.repeat(h.length))));
  for (const row of body) console.log(fmt(row));
}

const files = collectFiles();
const failures = [];
const overExcepted = [];
const warnings = [];
const seenExceptions = new Set();

for (const file of files) {
  const rel = toPosix(file);
  const lines = countLines(file);
  const { category, budget } = classify(rel);
  const exception = EXCEPTIONS[rel];

  if (exception) {
    seenExceptions.add(rel);
    if (lines > exception.lines) {
      failures.push({
        status: 'FAIL',
        lines,
        budget,
        category,
        file: rel,
        note: `excepted baseline ${exception.lines} (${exception.date}): grew by ${lines - exception.lines}`,
      });
    } else if (lines > budget) {
      overExcepted.push({
        status: 'EXCEPTION',
        lines,
        budget,
        category,
        file: rel,
        note: `baseline ${exception.lines} (${exception.date}) - ${exception.reason}`,
      });
    } else {
      warnings.push({
        status: 'WARN',
        lines,
        budget,
        category,
        file: rel,
        note: `exception no longer needed (baseline ${exception.lines}, ${exception.date}); remove it`,
      });
    }
    continue;
  }

  if (lines > budget) {
    failures.push({
      status: 'FAIL',
      lines,
      budget,
      category,
      file: rel,
      note: 'over budget, no exception recorded',
    });
  } else if (rel.endsWith('.tsx') && lines > BUDGETS.tsxWarn) {
    warnings.push({
      status: 'WARN',
      lines,
      budget,
      category,
      file: rel,
      note: `over ${BUDGETS.tsxWarn} component target (hard budget ${budget})`,
    });
  }
}

for (const [rel, exception] of Object.entries(EXCEPTIONS)) {
  if (!seenExceptions.has(rel)) {
    warnings.push({
      status: 'WARN',
      lines: 0,
      budget: classify(rel).budget,
      category: classify(rel).category,
      file: rel,
      note: `excepted file not found (baseline ${exception.lines}, ${exception.date}); remove stale exception`,
    });
  }
}

const byLinesDesc = (a, b) => b.lines - a.lines;
overExcepted.sort(byLinesDesc);
warnings.sort(byLinesDesc);
failures.sort(byLinesDesc);

console.log('File-size ratchet (see docs/file-size-guidelines/map.md)');
console.log(
  `Scanned ${files.length} files. Budgets: .ts <=${BUDGETS.ts}, .tsx <=${BUDGETS.tsx} (warn >${BUDGETS.tsxWarn}), ` +
    `hooks <=${BUDGETS.hook}, CSS <=${BUDGETS.css} (styles/features.css barrel <=${BUDGETS.cssBarrel}), Rust <=${BUDGETS.rust}.`,
);
printTable('Over budget but excepted (baselined — must not grow):', overExcepted);
printTable('Warnings (.tsx over target, or stale exceptions):', warnings);
printTable('Failures (hard breach):', failures);

if (failures.length > 0) {
  console.log(`\nFAIL: ${failures.length} hard breach(es). Shrink the file or split it; do not raise a baseline without a dated reason.`);
  process.exit(1);
}
console.log('\nPASS: no hard breaches. Baselined files must not grow past their recorded lines.');
