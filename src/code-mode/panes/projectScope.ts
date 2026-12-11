// Shared project scope + live loaders for FilesPane / EditorPane /
// DiffReviewPane: the project root comes from the workspace store
// (`app/workspaceRoot.ts`: host `code_root` when set, else the
// `agent_current_dir` initial default) and every live read is
// skipped outside Tauri, where the panes keep their fixture
// rendering. Unlike the preview scope this helper never invents a
// fallback root — a failed root lookup rejects (and is not cached)
// so panes can show an honest error instead of reading the wrong
// tree. Loaders re-resolve on every call and the hooks reload when
// the selected workspace changes.
import { useEffect, useState } from 'react';
import { agentReadSourceMatch, codeListFiles, codeReadFile } from '../bridge/ports/projects.ts';
import { codeChanges } from '../bridge/ports/proposals.ts';
import { codeGitStatus } from '../bridge/ports/versioning.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import {
  resetWorkspaceRootForTest, resolveWorkspaceRoot, useWorkspaceState,
} from '../app/workspaceRoot.ts';
import type { FileEntry } from '../bridge/shapes/project.ts';
import type { GitSummary } from '../bridge/shapes/versioning.ts';
import type { ChangeView, RecordView } from '../bridge/shapes/proposal.ts';
import type { ChangeFile, EditorLine, HunkLine } from './paneModel.ts';
import { isTauriAvailable } from './browserPreview.ts';
import { diffContentLines, splitContentLines } from './diffLines.ts';
import { highlightEditorLines } from './codeHighlight.ts';

/**
 * Fallback journal account for DiffReviewPane's live `code_changes`
 * read when no account is threaded (storybook/tests). The real app
 * threads HostApp's captured accountId (CodeApp -> PanesHost -> pane),
 * matching the run account ticket staging journals under; the journal
 * is scoped by `scope_digest(account, root)`, so a wrong account
 * honestly reads as no changes rather than another account's edits.
 */
export const AGENT_PANE_ACCOUNT = 'agent-pane';

/** Project root = selected workspace (store-cached; see workspaceRoot.ts). */
export function resolveProjectRoot(invoke?: BridgeInvoke): Promise<string> {
  return resolveWorkspaceRoot(invoke);
}

/** Test seam: forget the cached root so the next resolve re-invokes. */
export function resetProjectRootCache(): void {
  resetWorkspaceRootForTest();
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
  return numberedEditorLines(raw, 1);
}

function numberedEditorLines(raw: string[], startLine: number): EditorLine[] {
  return raw.map((line, i) => ({
    no: i + startLine,
    kind: 'ctx' as EditorLine['kind'],
    sign: '' as EditorLine['sign'],
    toks: line === '' ? [] : [{ text: line }],
  }));
}

// ---- DiffReviewPane changes ----

/**
 * Journal record to attach to a net change view: among records for the
 * path prefer a `proposed` one (the reviewable one), then the highest
 * revision. Net views aggregate per path, so multi-record paths cannot
 * be represented exactly here; accept/reject-all loops act on the full
 * records list instead (see changeActions.ts).
 */
export function recordForPath(records: RecordView[], path: string): RecordView | undefined {
  let best: RecordView | undefined;
  for (const r of records) {
    if (r.path !== path) continue;
    if (!best || (r.phase === 'proposed' && best.phase !== 'proposed')
      || (r.phase === best.phase && r.revision > best.revision)) best = r;
  }
  return best;
}

/** One ChangeView (full before/after contents) -> one pane file section. */
export function changeToFile(change: ChangeView, record?: RecordView): ChangeFile {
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
    ...(record ? { recordId: record.id, revision: record.revision } : {}),
  };
}

export function changesToFiles(changes: ChangeView[], records: RecordView[] = []): ChangeFile[] {
  return changes.map((c) => changeToFile(c, recordForPath(records, c.path)));
}

// ---- loaders (injectable invoke for tests) ----

export async function loadProjectFiles(invoke?: BridgeInvoke): Promise<ProjectFileRow[]> {
  const root = await resolveProjectRoot(invoke);
  return mapFileEntries(await codeListFiles({ root }, invoke));
}

export async function loadProjectFileLines(
  path: string, invoke?: BridgeInvoke, workspace?: string,
): Promise<EditorLine[]> {
  const root = workspace ?? await resolveProjectRoot(invoke);
  const content = await codeReadFile({ root, path }, invoke);
  // Live files render syntax-highlighted (codeHighlight.ts); the plain
  // textToEditorLines split stays the unhighlighted base mapping.
  return highlightEditorLines(textToEditorLines(content.text), path);
}

/** Live files + full journal records (records drive accept/reject-all). */
export interface ProjectChangesPayload {
  files: ChangeFile[];
  records: RecordView[];
}

export async function loadProjectChangesPayload(
  invoke?: BridgeInvoke, account: string = AGENT_PANE_ACCOUNT, workspace?: string,
): Promise<ProjectChangesPayload> {
  const root = workspace ?? await resolveProjectRoot(invoke);
  const payload = await codeChanges({ account, root }, invoke);
  return { files: changesToFiles(payload.changes, payload.records), records: payload.records };
}

export async function loadProjectChanges(
  invoke?: BridgeInvoke, account: string = AGENT_PANE_ACCOUNT,
): Promise<ChangeFile[]> {
  return (await loadProjectChangesPayload(invoke, account)).files;
}

/** Whole-tree git status for the Changes pane's Uncommitted totals/rows. */
export async function loadProjectGitStatus(invoke?: BridgeInvoke, workspace?: string): Promise<GitSummary> {
  const root = workspace ?? await resolveProjectRoot(invoke);
  return codeGitStatus({ root }, invoke);
}

// ---- hooks: fixture outside Tauri, live inside it ----

export type ProjectFilesState =
  | { status: 'fixture' }
  | { status: 'loading' }
  | { status: 'ready'; rows: ProjectFileRow[] }
  | { status: 'error'; error: string };

export function useProjectFiles(reloadNonce = 0): ProjectFilesState {
  const [state, setState] = useState<ProjectFilesState>(
    () => (isTauriAvailable() ? { status: 'loading' } : { status: 'fixture' }),
  );
  const { root: workspaceRoot } = useWorkspaceState();
  useEffect(() => {
    if (!isTauriAvailable()) return;
    let cancelled = false;
    setState({ status: 'loading' });
    loadProjectFiles()
      .then((rows) => { if (!cancelled) setState({ status: 'ready', rows }); })
      .catch((e: unknown) => { if (!cancelled) setState({ status: 'error', error: errText(e) }); });
    return () => { cancelled = true; };
  }, [reloadNonce, workspaceRoot]);
  return state;
}

export type ProjectFileState =
  | { status: 'fixture' }
  | { status: 'loading'; path: string; matchNonce?: number }
  | { status: 'ready'; path: string; lines: EditorLine[]; matchNonce?: number; clipped?: boolean }
  | { status: 'error'; path: string; error: string; matchNonce?: number };

export interface SourceMatchTarget {
  line: number;
  sessionId: string;
  nonce: number;
}

export function useProjectFile(path: string | null, reloadNonce = 0, sourceMatch?: SourceMatchTarget, workspace?: string): ProjectFileState {
  const [state, setState] = useState<ProjectFileState>(() => (
    path !== null && isTauriAvailable() ? { status: 'loading', path } : { status: 'fixture' }
  ));
  const { root: workspaceRoot } = useWorkspaceState();
  useEffect(() => {
    if (path === null || !isTauriAvailable()) {
      setState({ status: 'fixture' });
      return;
    }
    let cancelled = false;
    const matchNonce = sourceMatch?.nonce;
    setState({ status: 'loading', path, matchNonce });
    const load = sourceMatch
      ? agentReadSourceMatch({ path, sessionId: sourceMatch.sessionId, line: sourceMatch.line })
        .then(({ lines, startLine, clipped }) => ({
          lines: highlightEditorLines(numberedEditorLines(lines, startLine), path), clipped,
        }))
      : loadProjectFileLines(path, undefined, workspace).then((lines) => ({ lines }));
    load
      .then((file) => { if (!cancelled) setState({ status: 'ready', path, matchNonce, ...file }); })
      .catch((e: unknown) => {
        if (!cancelled) setState({ status: 'error', path, matchNonce, error: errText(e) });
      });
    return () => { cancelled = true; };
  }, [path, reloadNonce, workspaceRoot, sourceMatch, workspace]);
  return state;
}

export type ProjectChangesState =
  | { status: 'fixture' }
  | { status: 'loading' }
  | { status: 'ready'; files: ChangeFile[]; records: RecordView[] }
  | { status: 'error'; error: string };

export function useProjectChanges(
  account: string = AGENT_PANE_ACCOUNT, reloadNonce = 0, workspace?: string,
): ProjectChangesState {
  const [state, setState] = useState<ProjectChangesState>(
    () => (isTauriAvailable() ? { status: 'loading' } : { status: 'fixture' }),
  );
  const { root: workspaceRoot } = useWorkspaceState();
  useEffect(() => {
    if (!isTauriAvailable()) return;
    let cancelled = false;
    setState({ status: 'loading' });
    loadProjectChangesPayload(undefined, account, workspace)
      .then(({ files, records }) => {
        if (!cancelled) setState({ status: 'ready', files, records });
      })
      .catch((e: unknown) => { if (!cancelled) setState({ status: 'error', error: errText(e) }); });
    return () => { cancelled = true; };
  }, [account, reloadNonce, workspaceRoot, workspace]);
  return state;
}

export type ProjectGitStatusState =
  | { status: 'fixture' } | { status: 'loading' }
  | { status: 'ready'; summary: GitSummary } | { status: 'unavailable'; error: string };

/** Git status hook: fixture outside Tauri; failures stay silent (no totals line). */
export function useProjectGitStatus(reloadNonce = 0, workspace?: string): ProjectGitStatusState {
  const [state, setState] = useState<ProjectGitStatusState>(
    () => (isTauriAvailable() ? { status: 'loading' } : { status: 'fixture' }),
  );
  const { root: workspaceRoot } = useWorkspaceState();
  useEffect(() => {
    if (!isTauriAvailable()) return;
    let cancelled = false;
    setState({ status: 'loading' });
    loadProjectGitStatus(undefined, workspace)
      .then((summary) => { if (!cancelled) setState({ status: 'ready', summary }); })
      .catch((e: unknown) => { if (!cancelled) setState({ status: 'unavailable', error: errText(e) }); });
    return () => { cancelled = true; };
  }, [reloadNonce, workspaceRoot, workspace]);
  return state;
}
