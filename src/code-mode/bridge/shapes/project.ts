// Project/file/search wire types, mirroring
// `src-tauri/src/code/protocol.rs` field-for-field (RP-A2 single
// home) plus crate DTOs it re-exports. Option fields the Rust side
// serialises as null stay `| null` required; the one field Rust
// skips when absent (`FileEntry.sizeBytes`) is optional here.

/** One opened/remembered project root. */
export interface ProjectInfo {
  path: string;
  name: string;
}

/** `code_read_file` result: fenced text content (<= 64 KiB editor pin). */
export interface FileContent {
  path: string;
  text: string;
  sizeBytes: number;
}

/**
 * `code_read_document` result: honest states instead of errors for
 * missing/binary/oversized targets.
 */
export interface DocumentContent {
  path: string;
  text: string | null;
  sizeBytes: number | null;
  binary: boolean;
  oversized: boolean;
  missing: boolean;
}

/** Lowercase wire names (`file`, `directory`). */
export type FileKind = 'file' | 'directory';

export interface FileEntry {
  path: string;
  kind: FileKind;
  /** Absent for directories and unknown sizes (never invented). */
  sizeBytes?: number;
}

export interface DirectoryPage {
  entries: FileEntry[];
  truncated: boolean;
}

/** One framed instruction source; `text` is the framed, bounded content. */
export interface ProjectSource {
  path: string;
  text: string;
  truncated: boolean;
}

/** `code_project_context` result (B-F5); `notices` is preserved exactly. */
export interface ProjectContext {
  sources: ProjectSource[];
  notices: string[];
}

/** One retained content-search hit. */
export interface SearchMatch {
  path: string;
  line: number;
  column: number;
  excerpt: string;
  /** True only for hits from the proposed overlay (B-F6). */
  proposed: boolean;
}

/** Wire spellings for search limit reasons (RP-F7). */
export type LimitReason =
  | 'entry-cap'
  | 'total-bytes-cap'
  | 'file-bytes-cap'
  | 'per-file-cap'
  | 'retained-page'
  | 'timeout'
  | 'partial-files';

/**
 * Backend mode advertisement (F22 additive; assumed spellings for
 * RP-U19/U20/U21/U25 reconciliation). Absent field = no claim:
 * `structuralGrammar` present names the one pinned grammar
 * (RP-U21); `bm25` true only when the RP-U19 experiment passed;
 * `lsp` true only when the RP-U25 host has a server routed.
 */
export interface SearchModeAdvertisement {
  regex?: boolean;
  structuralGrammar?: string;
  bm25?: boolean;
  lsp?: boolean;
}

/** `code_search_files` / `code_project_matches` payload (B-F6). */
export interface SearchPayload {
  generation: number;
  matches: SearchMatch[];
  omittedCount: number;
  totalMatches: number;
  limited: boolean;
  limitReasons: LimitReason[];
  partialFiles: string[];
  /** Backend-supplied spill file for omitted matches (SE-07; F22). */
  spillPath?: string | null;
  /** Additive mode advertisement (F22; absent = no claim). */
  capabilities?: SearchModeAdvertisement;
}

/** `code_find_paths` payload (disk-only ranking; no `proposed` field). */
export interface FindPathsPayload {
  generation: number;
  paths: string[];
  omittedCount: number;
  limited: boolean;
  limitReasons: LimitReason[];
}

/**
 * Search mode accepted by the host (`literal` is the default there).
 * `regex` (RP-U20), `structural` (RP-U21, one pinned grammar) and
 * `bm25` (RP-U19, experiment-gated) are F22 additive spellings —
 * assumed for reconciliation; the panel only sends a mode the
 * backend advertised (search/SearchModes.ts derivation).
 */
export type SearchMode = 'literal' | 'regex' | 'structural' | 'bm25';
