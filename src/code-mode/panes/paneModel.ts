// Pure pane state logic + fixture types for the right-hand panes.
// UI-first: every transition here is local fixture state; real bridge
// wiring (editor / terminal / preview ports) replaces the callers later.
import type { DiffLine } from '../app/data.ts';

// ---- shared token / line shapes (pre-tokenized fixture data) ----

export type TokCls =
  | 'kw' | 'str' | 'num' | 'fn' | 'type' | 'key' | 'val' | 'comment' | 'const';

export interface Tok {
  text: string;
  c?: TokCls;
}

export interface EditorLine {
  no: number;
  /** '+', '-' in diff mode, '' otherwise. */
  sign: '' | '+' | '-';
  kind: 'ctx' | 'add' | 'del';
  toks: Tok[];
}

// ---- tabs ----

export type PaneKind =
  | 'editor' | 'diff' | 'terminal' | 'browser' | 'plan' | 'sidechat' | 'files' | 'canvas' | 'pulls';

/**
 * Selection-pill shortcut labels per platform (screenshots 00_42_27:
 * Windows shows Ctrl+L / Ctrl+Shift+S; macOS shows ⌘L / ⌘⇧S).
 */
export function selectionShortcuts(platform: string): {
  addToChat: string[];
  addToSideChat: string[];
} {
  const mac = /mac|iphone|ipad/i.test(platform);
  return mac
    ? { addToChat: ['⌘', 'L'], addToSideChat: ['⌘', '⇧', 'S'] }
    : { addToChat: ['Ctrl', 'L'], addToSideChat: ['Ctrl', 'Shift', 'S'] };
}

/** A selected editor range turned into a chat context reference. */
export interface SelectionRef {
  file: string;
  startLine: number;
  endLine: number;
}

/** Basename of a repo path ('config/default.yaml' -> 'default.yaml'). */
export function fileBaseName(path: string): string {
  return path.split('/').filter(Boolean).pop() ?? path;
}

export interface SelectionRectLike { left: number; top: number; bottom: number }
export interface RootRectLike { width: number; height: number }

/**
 * Floating selection-pill position relative to the pane root: above the
 * selection's first line (screenshots 23_54_22, 00_45_20), flipping below
 * when there is no room above; left clamped inside the root.
 */
export function selectionPillPlacement(
  sel: SelectionRectLike,
  root: RootRectLike,
): { left: number; top: number } {
  const left = Math.min(Math.max(8, sel.left), Math.max(8, root.width - 270));
  const above = sel.top - 42;
  let top = above >= 8 ? above : sel.bottom + 8;
  if (above < 8 && top > root.height - 44) top = Math.max(8, above);
  return { left, top };
}

/** Build a selection reference from line numbers (order-normalised). */
export function selectionRefFromLines(
  file: string,
  lines: number[],
): SelectionRef | null {
  if (lines.length === 0) return null;
  const sorted = [...lines].sort((a, b) => a - b);
  return { file, startLine: sorted[0], endLine: sorted[sorted.length - 1] };
}

/**
 * The host's `code_changes` payload is one net view per path with no
 * scope dimension (no staged/unstaged/commits labels), so the old
 * scope selector only relabelled the same list and carried a
 * fabricated diff-size stat. It was removed from the pane; see
 * DiffReviewPane.tsx.
 */

/** One file section inside the Changes review view. */
export interface ChangeFile {
  path: string;
  isNew?: boolean;
  hunks: Hunk[];
  /** Live journal record matched by path (see projectScope.ts), when known. */
  recordId?: string;
  revision?: number;
}

export interface PaneTab {
  id: string;
  label: string;
  kind: PaneKind;
  dirty?: boolean;
}

export interface TabState {
  tabs: PaneTab[];
  activeId: string | null;
}

export function closeTab(state: TabState, id: string): TabState {
  const idx = state.tabs.findIndex((t) => t.id === id);
  if (idx < 0) return state;
  const tabs = state.tabs.filter((t) => t.id !== id);
  if (tabs.length === 0) return { tabs, activeId: null };
  let activeId = state.activeId;
  if (activeId === id) {
    activeId = tabs[Math.min(idx, tabs.length - 1)].id;
  }
  return { tabs, activeId };
}

export function closeOtherTabs(state: TabState, id: string): TabState {
  const tab = state.tabs.find((t) => t.id === id);
  if (!tab) return state;
  return { tabs: [tab], activeId: id };
}

// ---- diff review ----

export type LineKind = DiffLine['kind'];

/** Shared DiffLine plus optional gutter numbers for the review pane. */
export interface HunkLine extends DiffLine {
  oldNo?: number;
  newNo?: number;
}

export interface Hunk {
  id: string;
  /** e.g. "@@ -58,3 +58,9 @@ def test_blocks..." */
  header: string;
  lines: HunkLine[];
}

export type Decision = 'pending' | 'accepted' | 'rejected';
export type Decisions = Record<string, Decision>;

export function decisionFor(d: Decisions, hunkId: string): Decision {
  return d[hunkId] ?? 'pending';
}

export function withDecision(
  d: Decisions,
  hunkId: string,
  decision: Decision,
): Decisions {
  return { ...d, [hunkId]: decision };
}

export function acceptAll(hunks: Hunk[], d: Decisions): Decisions {
  const next = { ...d };
  for (const h of hunks) next[h.id] = 'accepted';
  return next;
}

export function rejectAll(hunks: Hunk[], d: Decisions): Decisions {
  const next = { ...d };
  for (const h of hunks) next[h.id] = 'rejected';
  return next;
}

/** Apply one decision to every hunk belonging to the given file paths. */
export function withPathDecisions(
  d: Decisions,
  files: ChangeFile[],
  paths: string[],
  decision: Decision,
): Decisions {
  const next = { ...d };
  const wanted = new Set(paths);
  for (const f of files) {
    if (!wanted.has(f.path)) continue;
    for (const h of f.hunks) next[h.id] = decision;
  }
  return next;
}

export function pendingHunks(hunks: Hunk[], d: Decisions): Hunk[] {
  return hunks.filter((h) => decisionFor(d, h.id) === 'pending');
}

export interface DiffStats {
  added: number;
  removed: number;
}

export function hunkStats(h: Hunk): DiffStats {
  let added = 0;
  let removed = 0;
  for (const l of h.lines) {
    if (l.kind === 'add') added += 1;
    else if (l.kind === 'del') removed += 1;
  }
  return { added, removed };
}

export function fileStats(hunks: Hunk[]): DiffStats & { pending: number } {
  let added = 0;
  let removed = 0;
  for (const h of hunks) {
    const s = hunkStats(h);
    added += s.added;
    removed += s.removed;
  }
  return { added, removed, pending: hunks.length };
}

/**
 * Lines to show once a hunk is decided. Pending keeps the full diff.
 * Accepted drops deletions (the new text is kept, wash fades to ctx);
 * rejected drops additions (the original text is restored).
 */
export function resolvedLines(h: Hunk, decision: Decision): HunkLine[] {
  if (decision === 'pending') return h.lines;
  const drop: LineKind = decision === 'accepted' ? 'del' : 'add';
  return h.lines
    .filter((l) => l.kind !== drop)
    .map((l) => ({ ...l, kind: 'ctx' as LineKind }));
}

// ---- terminal ----

export interface TermLine {
  id: number;
  kind: 'cmd' | 'out';
  text: string;
}

export const TERMINAL_PROMPT = '$';
/** Fixture-shell `pwd` never prints a made-up absolute user path. */
export const TERMINAL_FIXTURE_PWD = 'unknown (fixture shell; no host cwd)';

function nextTermId(lines: TermLine[]): number {
  return lines.reduce((m, l) => Math.max(m, l.id), 0) + 1;
}

/**
 * Fixture shell: `echo` prints its argument, `pwd`/`ls` print canned
 * lines, `clear` wipes the scrollback, anything else echoes a canned
 * `$ <command>` line. Real PTY wiring replaces this later.
 */
export function runTerminalCommand(lines: TermLine[], raw: string): TermLine[] {
  const cmd = raw.trim();
  if (!cmd) return lines;
  if (cmd === 'clear') return [];
  const id = nextTermId(lines);
  const out: TermLine[] = [
    ...lines,
    { id, kind: 'cmd', text: `${TERMINAL_PROMPT} ${cmd}` },
  ];
  let text: string;
  if (cmd === 'echo' || cmd.startsWith('echo ')) {
    text = cmd.slice(4).trim();
  } else if (cmd === 'pwd') {
    text = TERMINAL_FIXTURE_PWD;
  } else if (cmd === 'ls') {
    text = 'README.md  pytest.ini  src  tests';
  } else {
    text = `$ ${cmd}`;
  }
  out.push({ id: id + 1, kind: 'out', text });
  return out;
}

/** Drag payload type for selection-to-composer drops (Cursor flow). */
export const SELECTION_REF_MIME = 'application/x-redchats-selection-ref';

export function parseSelectionRefDrag(data: DataTransfer): SelectionRef | null {
  const raw = data.getData(SELECTION_REF_MIME);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { file?: unknown; startLine?: unknown; endLine?: unknown };
    if (typeof value.file !== 'string' || value.file === '') return null;
    const start = Number(value.startLine);
    const end = Number(value.endLine);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 1 || end < start) return null;
    return { file: value.file, startLine: Math.round(start), endLine: Math.round(end) };
  } catch {
    return null;
  }
}
