/* ------------------------------------------------------------------ */
/* Files and staged changes (old src/code/types.ts)                    */
/* ------------------------------------------------------------------ */

export interface FileEntry {
  path: string;
  directory: boolean;
  size: number;
}

/** Rust `ChangeView` (`state.rs`) always serializes `conflict`; kept optional
 *  here to mirror the old frontend shape. */
export interface ChangeView {
  id: string;
  revision: number;
  path: string;
  before: string;
  after: string;
  created: boolean;
  applied: boolean;
  conflict?: boolean;
}

export interface EditorTab {
  path: string;
  label: string;
}

/* ------------------------------------------------------------------ */
/* Project context (old src/code/types.ts + `context.rs`)              */
/* ------------------------------------------------------------------ */

export interface ProjectSource {
  path: string;
  text: string;
  truncated: boolean;
}

export interface ProjectContext {
  directory: string;
  instructions: ProjectSource[];
  files: ProjectSource[];
  notices: string[];
}

/* ------------------------------------------------------------------ */
/* Saved projects (`projects.rs` `Project`)                            */
/* ------------------------------------------------------------------ */

export interface SavedProject {
  id: string;
  name: string;
  path: string;
}

/* ------------------------------------------------------------------ */
/* File finder and project search                                      */
/* (`file_finder.rs` `FileMatches`, `search.rs` `ProjectMatches`,      */
/*  old `FileFinder.tsx` / `ProjectSearch.tsx` usage)                  */
/* ------------------------------------------------------------------ */

export interface FileMatches {
  paths: string[];
  limited: boolean;
}

export interface ProjectMatch {
  path: string;
  line: number;
  excerpt: string;
}

export interface ProjectMatches {
  hits: ProjectMatch[];
  partialFiles: string[];
  limited: boolean;
}

/** Name used by the old `ProjectSearch.tsx` component for the same payload. */
export type SearchResults = ProjectMatches;
