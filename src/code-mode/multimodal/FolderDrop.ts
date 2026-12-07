// M-18 folder-drop model (F22-T3 experiment branches, split from
// MediaIntake.ts for the <=300 budget; MediaIntake re-exports these
// names so existing imports stay stable).
import {
  FOLDER_DROP_GUIDANCE,
  expandFolder,
  type FolderExpansion,
  type FolderExpansionInput,
} from './MediaIntake.ts';

// --- M-18 experiment-first folder drop (F22-T3) ----------------------------
// Recorded experiment finding (webview): `webkitGetAsEntry()` entries
// expose drop-relative `fullPath`, never an absolute filesystem path,
// so absolute path capture is NOT proven there; the honest branches
// are host-seam (RP-U28 drag-drop / RP-U24 FolderResult) or the M-17
// refusal guidance. `planFolderDrop` encodes exactly that choice.

export interface FolderDropProbe {
  /** True only if a seam proved absolute-path capture (not entry-relative). */
  absolutePathCaptured: boolean;
  /** True when the host native drag-drop/folder seam is available today. */
  hostFolderSeamAvailable: boolean;
}

export type FolderDropBranch = 'path-capture' | 'host-seam' | 'refused-unproven';

export interface FolderDropPlan {
  branch: FolderDropBranch;
  expansion: FolderExpansion;
  /** Named refusal text for the unproven branch (M-17 shipped guidance). */
  guidance?: string;
}

export function planFolderDrop(
  input: FolderExpansionInput,
  probe: FolderDropProbe,
): FolderDropPlan {
  const expansion = expandFolder(input);
  const branch: FolderDropBranch = probe.absolutePathCaptured
    ? 'path-capture'
    : probe.hostFolderSeamAvailable
      ? 'host-seam'
      : 'refused-unproven';
  if (expansion.status === 'refused-outside-root') {
    return { branch, expansion };
  }
  if (branch === 'refused-unproven') {
    return {
      branch,
      expansion: {
        status: 'refused-outside-root',
        guidance:
          'Folder path capture was not proven in this webview and no host ' +
          'drag-drop seam is available, so the folder was not attached. ' +
          FOLDER_DROP_GUIDANCE,
        countsAsContextPath: 0,
      },
      guidance: FOLDER_DROP_GUIDANCE,
    };
  }
  return { branch, expansion };
}

const WINDOWS_DEVICE_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/**
 * Dropped-entry path grammar (M-18/M-26 Windows rules): both `\` and
 * `/` separate; drive/UNC/absolute refused; `..` refused (never
 * strip-and-continue); trailing dot/space segments and `:` NTFS ADS
 * refused; device names (CON/NUL/…) refused case-insensitively.
 */
export function validateDroppedEntryPath(
  path: string,
): { ok: true } | { ok: false; reason: string } {
  if (path === '') return { ok: false, reason: 'empty entry path' };
  if (/[\0-\x1f]/.test(path)) return { ok: false, reason: 'entry path has control characters' };
  if (/^[a-zA-Z]:[\\/]/.test(path) || path.startsWith('\\\\') || path.startsWith('/') || path.startsWith('\\')) {
    return { ok: false, reason: 'absolute entry paths are refused — entries must stay inside the dropped folder' };
  }
  for (const segment of path.split(/[\\/]+/)) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') return { ok: false, reason: 'entry path escapes the dropped folder (".." segment)' };
    if (segment.endsWith('.') || segment.endsWith(' ')) {
      return { ok: false, reason: `entry segment "${segment}" has a trailing dot/space (Windows would rewrite it)` };
    }
    if (segment.includes(':')) return { ok: false, reason: `entry segment "${segment}" contains ":" (NTFS alternate data stream)` };
    const base = segment.split('.')[0]?.toLowerCase() ?? '';
    if (WINDOWS_DEVICE_NAMES.has(base)) {
      return { ok: false, reason: `entry segment "${segment}" is a Windows device name` };
    }
  }
  return { ok: true };
}

/** Four independent expansion caps + ratio/depth sanity (M-26 shape). */
export const FOLDER_ENTRY_CAPS = {
  maxEntries: 10_000,
  maxTotalExpandedBytes: 512 * 1024 * 1024,
  maxEntryExpandedBytes: 64 * 1024 * 1024,
  maxDepth: 32,
  maxExpansionRatio: 100,
} as const;

export interface FolderEntryInfo {
  path: string;
  expandedBytes: number;
  compressedBytes?: number;
}

export interface FolderCapsVerdict {
  ok: boolean;
  reasons: string[];
  depth: number;
}

/** Pure cap check over a host-seam entry listing; host containment stays authoritative. */
export function checkFolderEntryCaps(
  entries: readonly FolderEntryInfo[],
  caps: typeof FOLDER_ENTRY_CAPS = FOLDER_ENTRY_CAPS,
): FolderCapsVerdict {
  const reasons: string[] = [];
  let depth = 0;
  let total = 0;
  for (const entry of entries) {
    total += Math.max(0, entry.expandedBytes);
    depth = Math.max(depth, entry.path.split(/[\\/]+/).filter(Boolean).length);
    if (entry.expandedBytes > caps.maxEntryExpandedBytes) {
      reasons.push(`"${entry.path}" expands to ${entry.expandedBytes} bytes — over the ${caps.maxEntryExpandedBytes}-byte per-entry cap`);
    }
    if (entry.compressedBytes !== undefined && entry.compressedBytes > 0 &&
      entry.expandedBytes / entry.compressedBytes > caps.maxExpansionRatio) {
      reasons.push(`"${entry.path}" expansion ratio exceeds ${caps.maxExpansionRatio}:1 (possible decompression bomb)`);
    }
  }
  if (entries.length > caps.maxEntries) reasons.push(`${entries.length} entries — over the ${caps.maxEntries}-entry cap`);
  if (total > caps.maxTotalExpandedBytes) reasons.push(`expanded total ${total} bytes — over the ${caps.maxTotalExpandedBytes}-byte cap`);
  if (depth > caps.maxDepth) reasons.push(`nesting depth ${depth} — over the ${caps.maxDepth}-segment cap`);
  return { ok: reasons.length === 0, reasons, depth };
}

/** Structural `webkitGetAsEntry()` item seam (browser-only walker below). */
export interface DroppedEntryLike {
  isFile?: boolean;
  isDirectory?: boolean;
  name: string;
  /** Drop-relative only — never an absolute path (experiment finding). */
  fullPath?: string;
  createReader?: () => {
    readEntries(cb: (entries: DroppedEntryLike[]) => void): void;
  };
}

export interface DroppedEntryItemLike {
  webkitGetAsEntry?: () => DroppedEntryLike | null;
}

export interface CollectedDroppedEntries {
  /** Drop-relative paths (files and folders), caps-bounded. */
  paths: string[];
  fileCount: number;
  truncated: boolean;
}

/**
 * Walk dropped entries under caps. Browser-only in the app (callers
 * pass real DataTransferItems); pure over the structural seam so the
 * walk/caps are node-testable. Yields relative paths only.
 */
export async function collectDroppedEntries(
  items: readonly DroppedEntryItemLike[],
  caps: { maxEntries?: number; maxDepth?: number } = {},
): Promise<CollectedDroppedEntries> {
  const maxEntries = caps.maxEntries ?? FOLDER_ENTRY_CAPS.maxEntries;
  const maxDepth = caps.maxDepth ?? FOLDER_ENTRY_CAPS.maxDepth;
  const paths: string[] = [];
  let fileCount = 0;
  let truncated = false;
  const visit = async (entry: DroppedEntryLike, depth: number): Promise<void> => {
    if (paths.length >= maxEntries || depth > maxDepth) { truncated = true; return; }
    paths.push(entry.fullPath ?? entry.name);
    if (entry.isFile === true) { fileCount += 1; return; }
    if (entry.isDirectory === true && entry.createReader !== undefined) {
      const reader = entry.createReader();
      const children = await new Promise<DroppedEntryLike[]>((resolve) => {
        reader.readEntries((got) => resolve(got));
      });
      for (const child of children) await visit(child, depth + 1);
    }
  };
  for (const item of items) {
    const entry = item.webkitGetAsEntry?.();
    if (entry !== null && entry !== undefined) await visit(entry, 1);
  }
  return { paths, fileCount, truncated };
}
