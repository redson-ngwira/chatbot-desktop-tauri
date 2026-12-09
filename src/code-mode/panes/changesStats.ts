// Quantitative Changes-pane data (UI-SPEC "Changes", shots 160/174):
// journal totals summed from hunk lines, typed file badges, batch
// selection over real files, record-kind New flags, and the
// `code_git_status` (GitSummary) totals/rows for the Uncommitted
// scope. Pure helpers only — every number shown in the pane comes
// from here or from the journal/git payloads it summarises; nothing
// is fabricated (binary git totals stay null, per shapes/versioning).
import type { GitFileChange, GitSummary } from '../bridge/shapes/versioning.ts';
import type { RecordView } from '../bridge/shapes/proposal.ts';
import type { ChangeFile, Decisions, Hunk } from './paneModel.ts';
import { fileStats, pendingHunks as pendingOf } from './paneModel.ts';

// ---- totals ----

export interface ChangesTotals {
  added: number;
  removed: number;
  files: number;
  hunks: number;
}

/** Sum per-file +/- from hunk line kinds (ctx lines never count). */
export function totalsFromFiles(files: readonly ChangeFile[]): ChangesTotals {
  let added = 0;
  let removed = 0;
  let hunks = 0;
  for (const file of files) {
    const s = fileStats(file.hunks);
    added += s.added;
    removed += s.removed;
    hunks += file.hunks.length;
  }
  return { added, removed, files: files.length, hunks };
}

/** "+N −M" sign labels (screenshot counts use the minus glyph). */
export function diffCountLabels(added: number, removed: number): { addedLabel: string; removedLabel: string } {
  return { addedLabel: `+${added}`, removedLabel: `−${removed}` };
}

export function formatDiffCounts(added: number, removed: number): string {
  const { addedLabel, removedLabel } = diffCountLabels(added, removed);
  return `${addedLabel} ${removedLabel}`;
}

// ---- git status (code_git_status) ----

/**
 * Uncommitted totals from GitSummary, or null when no honest total
 * exists: unavailable/not-a-repo, or added/deletedLines null (the
 * host sets null when any change is binary — a total would be
 * invented). Callers omit the line/switch silently on null.
 */
export function totalsFromGitSummary(summary: GitSummary | null | undefined): ChangesTotals | null {
  if (!summary?.isRepo || summary.addedLines == null || summary.deletedLines == null) return null;
  return {
    added: summary.addedLines,
    removed: summary.deletedLines,
    files: summary.changes.length,
    hunks: summary.changes.length,
  };
}

/** Per-file git rows in host order (counts stay nullable: binary/untracked). */
export function gitChangeRows(summary: GitSummary | null | undefined): GitFileChange[] {
  return summary?.changes ?? [];
}

/** Git "New": untracked files and files added to the index. */
export function gitChangeIsNew(row: Pick<GitFileChange, 'kind'>): boolean {
  return row.kind === 'untracked' || row.kind === 'added';
}

/** Display for a nullable git line count. */
export function gitCountLabel(count: number | null): string {
  return count == null ? '—' : String(count);
}

// ---- scope (journal vs uncommitted) ----

export type ChangesScope = 'agent' | 'uncommitted';

/**
 * Scopes with a real data source behind them. The two-option switch
 * exists only when BOTH exist; a lone source keeps the static label
 * (journal) or shows only git (no journal changes). Staged/unstaged
 * splits are never offered: code_git_status totals are whole-tree.
 */
export function availableChangesScopes(hasJournal: boolean, gitTotals: ChangesTotals | null): ChangesScope[] {
  if (hasJournal && gitTotals) return ['agent', 'uncommitted'];
  if (hasJournal) return ['agent'];
  if (gitTotals) return ['uncommitted'];
  return [];
}

export function resolveChangesScope(requested: ChangesScope, available: readonly ChangesScope[]): ChangesScope {
  return available.includes(requested) ? requested : available[0] ?? 'agent';
}

// ---- typed badges (screenshot family: JS orange, TS blue, # pink, tsx teal) ----

export interface FileTypeBadge {
  label: string;
  /** Badge key (also handy as a test/lookup id). */
  kind: string;
  color: string;
  title: string;
}

const BADGE_TS: FileTypeBadge = { label: 'TS', kind: 'ts', color: '#3178c6', title: 'TypeScript file' };
const BADGE_TSX: FileTypeBadge = { label: '<>', kind: 'tsx', color: '#0f766e', title: 'TSX file' };
const BADGE_JS: FileTypeBadge = { label: 'JS', kind: 'js', color: '#e8590c', title: 'JavaScript file' };
const BADGE_CSS: FileTypeBadge = { label: '#', kind: 'css', color: '#db2777', title: 'CSS file' };
const BADGE_MD: FileTypeBadge = { label: '#', kind: 'md', color: '#db2777', title: 'Markdown file' };
const BADGE_HTML: FileTypeBadge = { label: '<>', kind: 'html', color: '#2563eb', title: 'HTML/XML file' };
const BADGE_PY: FileTypeBadge = { label: 'PY', kind: 'py', color: '#3776ab', title: 'Python file' };
const BADGE_RS: FileTypeBadge = { label: 'RS', kind: 'rs', color: '#b7410e', title: 'Rust file' };
const BADGE_JSON: FileTypeBadge = { label: '{}', kind: 'json', color: '#a16207', title: 'JSON file' };
const BADGE_YAML: FileTypeBadge = { label: 'YAML', kind: 'yaml', color: '#cb171e', title: 'YAML file' };

const BADGE_BY_EXT: Record<string, FileTypeBadge> = {
  ts: BADGE_TS, mts: BADGE_TS, cts: BADGE_TS,
  tsx: BADGE_TSX,
  js: BADGE_JS, mjs: BADGE_JS, cjs: BADGE_JS,
  jsx: BADGE_TSX,
  css: BADGE_CSS, scss: BADGE_CSS, less: BADGE_CSS,
  md: BADGE_MD, markdown: BADGE_MD, mdx: BADGE_MD,
  html: BADGE_HTML, htm: BADGE_HTML, xml: BADGE_HTML, svg: BADGE_HTML,
  py: BADGE_PY, pyi: BADGE_PY,
  rs: BADGE_RS,
  json: BADGE_JSON, jsonc: BADGE_JSON,
  yaml: BADGE_YAML, yml: BADGE_YAML,
};

/** Lowercase extension of the basename, or '' (none / dotfile / trailing dot). */
export function fileExtension(path: string): string {
  const base = path.split(/[\\/]/).filter(Boolean).pop() ?? path;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

/** Extension -> typed badge; unknown extensions fall back to a grey label. */
export function fileTypeBadge(path: string): FileTypeBadge {
  const ext = fileExtension(path);
  const known = BADGE_BY_EXT[ext];
  if (known) return known;
  const label = ext.replace(/[^a-z0-9]/g, '').slice(0, 4).toUpperCase();
  return {
    label: label || '•',
    kind: 'generic',
    color: '#737373',
    title: ext ? `${ext} file` : 'File',
  };
}

// ---- New flag from the journal record kind ----

/**
 * Mark files whose journal record is a `create` as New (in addition
 * to the ChangeView before===null flag projectScope already sets).
 * Returns new file objects only for rows that change.
 */
export function withRecordNewFlags(files: readonly ChangeFile[], records: readonly RecordView[]): ChangeFile[] {
  const createPaths = new Set(records.filter((r) => r.kind === 'create').map((r) => r.path));
  if (createPaths.size === 0) return [...files];
  return files.map((f) => (createPaths.has(f.path) && !f.isNew ? { ...f, isNew: true } : f));
}

// ---- batch selection (checkboxes scope the pane's real actions) ----

/** Toggle one path in the selection list (order = first-checked order). */
export function togglePathSelection(selected: readonly string[], path: string): string[] {
  return selected.includes(path) ? selected.filter((p) => p !== path) : [...selected, path];
}

/** Selected paths that still exist in `files`, in file order, deduped. */
export function selectedPathsAmong(files: readonly ChangeFile[], selected: readonly string[]): string[] {
  const wanted = new Set(selected);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const f of files) {
    if (!wanted.has(f.path) || seen.has(f.path)) continue;
    seen.add(f.path);
    out.push(f.path);
  }
  return out;
}

export function filesForPaths(files: readonly ChangeFile[], paths: readonly string[]): ChangeFile[] {
  const wanted = new Set(paths);
  return files.filter((f) => wanted.has(f.path));
}

export function hunksForPaths(files: readonly ChangeFile[], paths: readonly string[]): Hunk[] {
  return filesForPaths(files, paths).flatMap((f) => f.hunks);
}

// ---- pane derivation (one pure seam for DiffReviewPane state) ----

export interface ChangesPaneDerived {
  gitTotals: ChangesTotals | null;
  journalTotals: ChangesTotals;
  availableScopes: ChangesScope[];
  scope: ChangesScope;
  primaryTotals: ChangesTotals;
  selectedEffective: string[];
  scopedHunks: Hunk[];
  pending: Hunk[];
  reviewed: number;
  /** Files hunk-staging may target (checkbox selection limits it, like Accept/Reject). */
  stageFiles: ChangeFile[];
}

export function deriveChangesPane(args: {
  files: readonly ChangeFile[];
  decisions: Decisions;
  selectedPaths: readonly string[];
  scopePref: ChangesScope;
  gitSummary: GitSummary | null;
}): ChangesPaneDerived {
  const gitTotals = totalsFromGitSummary(args.gitSummary);
  const journalTotals = totalsFromFiles(args.files);
  const availableScopes = availableChangesScopes(args.files.length > 0, gitTotals);
  const scope = resolveChangesScope(args.scopePref, availableScopes);
  const selectedEffective = selectedPathsAmong(args.files, args.selectedPaths);
  const scopedHunks = selectedEffective.length > 0
    ? hunksForPaths(args.files, selectedEffective)
    : args.files.flatMap((f) => f.hunks);
  const pending = pendingOf(scopedHunks, args.decisions);
  return {
    gitTotals,
    journalTotals,
    availableScopes,
    scope,
    primaryTotals: scope === 'uncommitted' && gitTotals ? gitTotals : journalTotals,
    selectedEffective,
    scopedHunks,
    pending,
    reviewed: scopedHunks.length - pending.length,
    stageFiles: selectedEffective.length > 0 ? filesForPaths(args.files, selectedEffective) : [...args.files],
  };
}
