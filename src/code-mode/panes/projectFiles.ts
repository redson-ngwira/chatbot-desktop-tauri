// Project file rows + editor lines (split from projectScope).

import type { FileEntry } from '../bridge/shapes/project.ts';
import type { EditorLine } from './paneModel.ts';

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

export function numberedEditorLines(raw: string[], startLine: number): EditorLine[] {
  return raw.map((line, i) => ({
    no: i + startLine,
    kind: 'ctx' as EditorLine['kind'],
    sign: '' as EditorLine['sign'],
    toks: line === '' ? [] : [{ text: line }],
  }));
}
