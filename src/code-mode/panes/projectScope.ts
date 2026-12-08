// Shared project scope + live loaders for FilesPane / EditorPane /
// DiffReviewPane, mirroring browserPreview.ts: the project root is the
// process cwd (`agent_current_dir`, cached module-wide) and every live
// read is skipped outside Tauri, where the panes keep their fixture
// rendering. Unlike the preview scope this helper never invents a
// fallback root — a failed cwd lookup rejects (and is not cached) so
// panes can show an honest error instead of reading the wrong tree.
import { useEffect, useState } from 'react';
import { codeListFiles, codeReadFile } from '../bridge/ports/projects.ts';
import { codeChanges } from '../bridge/ports/proposals.ts';
import { agentCurrentDir } from '../bridge/ports/preview.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import type { FileEntry } from '../bridge/shapes/project.ts';
import type { ChangeView } from '../bridge/shapes/proposal.ts';
import type { ChangeFile, EditorLine, HunkLine } from './paneModel.ts';
import { isTauriAvailable } from './browserPreview.ts';

/**
 * Journal account used by DiffReviewPane's live `code_changes` read.
 * `changes_inner` scopes the journal by `scope_digest(account, root)`,
 * and CodeApp's real accountId is not threaded down to the panes, so
 * the pane reads the journal keyed by this constant ('agent-pane',
 * in the same style as the browser preview's 'browser-pane' owner).
 * Divergence: ticket staging ran under the run's account, so staged
 * run edits journal under that account and will NOT show up here
 * until the real accountId is threaded to the panes. The pane then
 * honestly reports no changes instead of another account's journal.
 */
export const AGENT_PANE_ACCOUNT = 'agent-pane';

let rootPromise: Promise<string> | null = null;

/** Project root = process cwd, resolved once and cached. */
export function resolveProjectRoot(invoke?: BridgeInvoke): Promise<string> {
  rootPromise ??= agentCurrentDir(invoke).catch((e: unknown) => {
    rootPromise = null;
    throw e;
  });
  return rootPromise;
}

/** Test seam: forget the cached root so the next resolve re-invokes. */
export function resetProjectRootCache(): void {
  rootPromise = null;
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// ---- FilesPane rows ----

export type FileGlyphKind = 'py' | 'ini' | 'md';

export interface ProjectFileRow {
  /** Project-relative slash path; the value handed to onOpenFile. */
  path: string;
  name: string;
  folder?: string;
  kind: FileGlyphKind;
  sizeBytes?: number;
}

/** Existing pane glyph classes: .py code, .ini settings, else text. */
export function fileGlyphKind(path: string): FileGlyphKind {
  const lower = path.toLowerCase();
  if (lower.endsWith('.py')) return 'py';
  if (lower.endsWith('.ini')) return 'ini';
  return 'md';
}

/**
 * Map host `FileEntry[]` (recursive regular files, host-enforced) to
 * the Files row model. Directory entries are skipped: this list opens
 * files, it does not browse folders.
 */
export function mapFileEntries(entries: FileEntry[]): ProjectFileRow[] {
  const rows: ProjectFileRow[] = [];
  for (const entry of entries) {
    if (entry.kind !== 'file') continue;
    const parts = entry.path.split('/').filter(Boolean);
    const name = parts.pop() ?? entry.path;
    rows.push({
      path: entry.path,
      name,
      ...(parts.length > 0 ? { folder: parts.join('/') } : {}),
      kind: fileGlyphKind(entry.path),
      ...(entry.sizeBytes != null ? { sizeBytes: entry.sizeBytes } : {}),
    });
  }
  return rows;
}

/** Case-insensitive substring match over name + folder + path. */
export function filterFileRows(rows: ProjectFileRow[], query: string): ProjectFileRow[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return rows;
  return rows.filter((r) => `${r.name} ${r.folder ?? ''} ${r.path}`.toLowerCase().includes(needle));
}

// ---- EditorPane lines ----

/** Plain-text lines for the editor view (no tokenizer on live text). */
export function textToEditorLines(text: string): EditorLine[] {
  const raw = text === '' ? [''] : text.split('\n');
  if (raw.length > 1 && raw[raw.length - 1] === '') raw.pop();
  return raw.map((line, i) => ({
    no: i + 1,
    kind: 'ctx' as EditorLine['kind'],
    sign: '' as EditorLine['sign'],
    toks: line === '' ? [] : [{ text: line }],
  }));
}

// ---- DiffReviewPane changes ----

export function splitContentLines(text: string | null): string[] {
  if (text === null || text === '') return [];
  const raw = text.split('\n');
  if (raw[raw.length - 1] === '') raw.pop();
  return raw;
}

const MAX_DIFF_CELLS = 1_000_001;

/**
 * Line diff (LCS) between full before/after contents. Oversized pairs
 * fall back to every before line deleted + every after line added
 * (counts stay truthful; context is not invented by a smarter merge).
 */
export function diffContentLines(before: string[], after: string[]): HunkLine[] {
  const n = before.length;
  const m = after.length;
  if ((n + 1) * (m + 1) > MAX_DIFF_CELLS) {
    return [
      ...before.map((text, i): HunkLine => ({ kind: 'del', text, oldNo: i + 1 })),
      ...after.map((text, i): HunkLine => ({ kind: 'add', text, newNo: i + 1 })),
    ];
  }
  const dp = new Uint32Array((n + 1) * (m + 1));
  const at = (i: number, j: number): number => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[at(i, j)] = before[i] === after[j]
        ? dp[at(i + 1, j + 1)] + 1
        : Math.max(dp[at(i + 1, j)], dp[at(i, j + 1)]);
    }
  }
  const lines: HunkLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      lines.push({ kind: 'ctx', text: before[i] as string, oldNo: i + 1, newNo: j + 1 });
      i += 1; j += 1;
    } else if (dp[at(i + 1, j)] >= dp[at(i, j + 1)]) {
      lines.push({ kind: 'del', text: before[i] as string, oldNo: i + 1 });
      i += 1;
    } else {
      lines.push({ kind: 'add', text: after[j] as string, newNo: j + 1 });
      j += 1;
    }
  }
  while (i < n) { lines.push({ kind: 'del', text: before[i] as string, oldNo: i + 1 }); i += 1; }
  while (j < m) { lines.push({ kind: 'add', text: after[j] as string, newNo: j + 1 }); j += 1; }
  return lines;
}

/** One ChangeView (full before/after contents) -> one pane file section. */
export function changeToFile(change: ChangeView): ChangeFile {
  const before = splitContentLines(change.before);
  const after = splitContentLines(change.after);
  const lines: HunkLine[] = change.before === null
    ? after.map((text, i): HunkLine => ({ kind: 'add', text, newNo: i + 1 }))
    : change.after === null
      ? before.map((text, i): HunkLine => ({ kind: 'del', text, oldNo: i + 1 }))
      : diffContentLines(before, after);
  return {
    path: change.path,
    ...(change.before === null ? { isNew: true } : {}),
    hunks: [{ id: `live:${change.path}`, header: '', lines }],
  };
}

export function changesToFiles(changes: ChangeView[]): ChangeFile[] {
  return changes.map(changeToFile);
}

// ---- loaders (injectable invoke for tests) ----

export async function loadProjectFiles(invoke?: BridgeInvoke): Promise<ProjectFileRow[]> {
  const root = await resolveProjectRoot(invoke);
  return mapFileEntries(await codeListFiles({ root }, invoke));
}

export async function loadProjectFileLines(
  path: string, invoke?: BridgeInvoke,
): Promise<EditorLine[]> {
  const root = await resolveProjectRoot(invoke);
  const content = await codeReadFile({ root, path }, invoke);
  return textToEditorLines(content.text);
}

export async function loadProjectChanges(
  invoke?: BridgeInvoke, account: string = AGENT_PANE_ACCOUNT,
): Promise<ChangeFile[]> {
  const root = await resolveProjectRoot(invoke);
  const payload = await codeChanges({ account, root }, invoke);
  return changesToFiles(payload.changes);
}

// ---- hooks: fixture outside Tauri, live inside it ----

export type ProjectFilesState =
  | { status: 'fixture' }
  | { status: 'loading' }
  | { status: 'ready'; rows: ProjectFileRow[] }
  | { status: 'error'; error: string };

export function useProjectFiles(): ProjectFilesState {
  const [state, setState] = useState<ProjectFilesState>(
    () => (isTauriAvailable() ? { status: 'loading' } : { status: 'fixture' }),
  );
  useEffect(() => {
    if (!isTauriAvailable()) return;
    let cancelled = false;
    loadProjectFiles()
      .then((rows) => { if (!cancelled) setState({ status: 'ready', rows }); })
      .catch((e: unknown) => { if (!cancelled) setState({ status: 'error', error: errText(e) }); });
    return () => { cancelled = true; };
  }, []);
  return state;
}

export type ProjectFileState =
  | { status: 'fixture' }
  | { status: 'loading'; path: string }
  | { status: 'ready'; path: string; lines: EditorLine[] }
  | { status: 'error'; path: string; error: string };

export function useProjectFile(path: string | null): ProjectFileState {
  const [state, setState] = useState<ProjectFileState>(() => (
    path !== null && isTauriAvailable() ? { status: 'loading', path } : { status: 'fixture' }
  ));
  useEffect(() => {
    if (path === null || !isTauriAvailable()) {
      setState({ status: 'fixture' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading', path });
    loadProjectFileLines(path)
      .then((lines) => { if (!cancelled) setState({ status: 'ready', path, lines }); })
      .catch((e: unknown) => {
        if (!cancelled) setState({ status: 'error', path, error: errText(e) });
      });
    return () => { cancelled = true; };
  }, [path]);
  return state;
}

export type ProjectChangesState =
  | { status: 'fixture' }
  | { status: 'loading' }
  | { status: 'ready'; files: ChangeFile[] }
  | { status: 'error'; error: string };

export function useProjectChanges(account: string = AGENT_PANE_ACCOUNT): ProjectChangesState {
  const [state, setState] = useState<ProjectChangesState>(
    () => (isTauriAvailable() ? { status: 'loading' } : { status: 'fixture' }),
  );
  useEffect(() => {
    if (!isTauriAvailable()) return;
    let cancelled = false;
    loadProjectChanges(undefined, account)
      .then((files) => { if (!cancelled) setState({ status: 'ready', files }); })
      .catch((e: unknown) => { if (!cancelled) setState({ status: 'error', error: errText(e) }); });
    return () => { cancelled = true; };
  }, [account]);
  return state;
}
