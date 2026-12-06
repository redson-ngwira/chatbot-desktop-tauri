#!/usr/bin/env node
// Zero-dependency file-size ratchet. See docs/file-size-guidelines/map.md.
//
// Walks:
//   src/code-next/**/*.{ts,tsx,css}
//   src-tauri/src/code/**/*.rs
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

// Baseline exceptions recorded 2026-12-06 from `wc -l` (all walked files end
// with a newline, so this script's count matches). `lines` is the recorded
// baseline: the file may shrink freely but must not grow past it. Remove an
// entry once the file is back within budget.
const EXCEPTIONS = {
  'src/code-next/CodeWorkspaceNext.tsx': {
    lines: 461,
    date: '2026-12-06',
    reason: 'Composition root wiring panes; extract embedded ProjectSearchNext opportunistically.',
  },
  'src/code-next/bridge/api.ts': {
    lines: 420,
    date: '2026-12-06',
    reason: 'Many thin Tauri wrappers, long by endpoint count; split by domain before further growth.',
  },
  'src/code-next/bridge/types.ts': {
    lines: 408,
    date: '2026-12-06',
    reason: 'Pure types only, no logic; split by domain for navigation before further growth.',
  },
  'src/code-next/features/conversation/ComposerNext.tsx': {
    lines: 886,
    date: '2026-12-06',
    reason: 'Main component ~620 lines (text/mode state, mention search, submit/queue); split-candidate.',
  },
  'src/code-next/features/conversation/steps.ts': {
    lines: 475,
    date: '2026-12-06',
    reason: 'Pure cohesive transforms; split types from grouping/describers before further growth.',
  },
  'src/code-next/features/files/FilesPaneNext.tsx': {
    lines: 414,
    date: '2026-12-06',
    reason: 'Single ~270-line component plus props; re-evaluate if editing lands here.',
  },
  'src/code-next/features/review/DiffView.tsx': {
    lines: 357,
    date: '2026-12-06',
    reason: 'Pure diffLines algorithm + two views; move algorithm to a .ts sibling for render-free testing.',
  },
  'src/code-next/features/review/ReviewPaneNext.tsx': {
    lines: 570,
    date: '2026-12-06',
    reason: 'Three subcomponents plus ~210-line main; split subcomponents when next touched.',
  },
  'src/code-next/features/session/contextBudget.ts': {
    lines: 352,
    date: '2026-12-06',
    reason: 'Small pure functions (bytes/clip/compact/checkpoint); breadth of one domain, highly testable.',
  },
  'src/code-next/features/session/storage.ts': {
    lines: 426,
    date: '2026-12-06',
    reason: 'Types + validation/repair + IndexedDB adapter; separate validation for testability without fake IDB.',
  },
  'src/code-next/features/session/useCodeSessionNext.ts': {
    lines: 415,
    date: '2026-12-06',
    reason: 'Hook orchestration after transport/toolLoop/history extraction (was 1103); persistence wiring + approvals + wrappers. Split further only if it grows.',
  },
  'src/code-next/features/session/toolLoop.ts': {
    lines: 492,
    date: '2026-12-06',
    reason: 'Run execution module (executeSend + runModelLoop); split executeSend from runModelLoop as next step per audit.',
  },
  'src/code-next/features/verification/BrowserPaneNext.tsx': {
    lines: 568,
    date: '2026-12-06',
    reason: 'PageInspection plus ~356-line BrowserPaneNext; extract inspection component + lifecycle hook.',
  },
  'src/code-next/features/verification/TerminalPaneNext.tsx': {
    lines: 478,
    date: '2026-12-06',
    reason: 'TerminalSessionNext (~270, xterm lifecycle) plus tab shell; move session to its own file.',
  },
  'src/code-next/features/verification/TracePaneNext.tsx': {
    lines: 358,
    date: '2026-12-06',
    reason: 'Helpers + TraceRow + pane, each modest; watch only.',
  },
  'src/code-next/state/store.tsx': {
    lines: 425,
    date: '2026-12-06',
    reason: 'Layout persistence + reducers + provider + selector hooks; split layout storage when touched.',
  },
  'src/code-next/styles/features/composer.css': {
    lines: 650,
    date: '2026-12-06',
    reason: 'Split from the former features.css aggregator by banner; still over the 400 budget, split further by section.',
  },
  'src/code-next/styles/features/files.css': {
    lines: 642,
    date: '2026-12-06',
    reason: 'Split from the former features.css aggregator by banner; still over the 400 budget, split further by section.',
  },
  'src/code-next/styles/features/review.css': {
    lines: 992,
    date: '2026-12-06',
    reason: 'Split from the former features.css aggregator by banner; still over the 400 budget, split further by section.',
  },
  'src/code-next/styles/features/verification.css': {
    lines: 499,
    date: '2026-12-06',
    reason: 'Split from the former features.css aggregator by banner; still over the 400 budget, split further by section.',
  },
  'src/code-next/styles/index.css': {
    lines: 406,
    date: '2026-12-06',
    reason: 'Documented base layer (shell/panes/buttons/inputs/badges); 6 lines over the 400 CSS budget at baseline.',
  },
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
    if (rel === 'src/code-next/styles/features.css') {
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
  walk(join(repoRoot, 'src/code-next'), ['.ts', '.tsx', '.css'], files);
  walk(join(repoRoot, 'src-tauri/src/code'), ['.rs'], files);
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
