/**
 * Typed Tauri bridge for Code mode — folder/project selection, files and
 * search wrappers (split from `api.ts` by domain; command names and
 * argument shapes unchanged).
 */
import { invoke } from '@tauri-apps/api/core';
import type { FileEntry, FileMatches, ProjectMatches, SavedProject } from './types';

/* ------------------------------------------------------------------ */
/* Project selection (`files.rs`, `projects.rs`)                       */
/* ------------------------------------------------------------------ */

/** `code_open_folder` → selected root path, or `null` if cancelled */
export function openFolder(accountId: string): Promise<string | null> {
  return invoke<string | null>('code_open_folder', { accountId });
}

/** `code_root` → current root path for the profile, or `null` */
export function readRoot(accountId: string): Promise<string | null> {
  return invoke<string | null>('code_root', { accountId });
}

/** `code_projects` → `SavedProject[]` */
export function listProjects(accountId: string): Promise<SavedProject[]> {
  return invoke<SavedProject[]>('code_projects', { accountId });
}

/** `code_reopen_project` → root path of the reopened project */
export function reopenProject(accountId: string, id: string): Promise<string> {
  return invoke<string>('code_reopen_project', { accountId, id });
}

/* ------------------------------------------------------------------ */
/* Files (`files.rs`, `file_finder.rs`, `search.rs`)                   */
/* ------------------------------------------------------------------ */

/** `code_list_files` → `FileEntry[]` */
export function listFiles(path: string): Promise<FileEntry[]> {
  return invoke<FileEntry[]>('code_list_files', { path });
}

/** `code_read_file` → line-numbered text excerpt */
export function readFile(
  path: string,
  startLine?: number,
  lineCount?: number,
): Promise<string> {
  return invoke<string>('code_read_file', { path, startLine, lineCount });
}

/** `code_read_document` → full editable text */
export function readDocument(path: string): Promise<string> {
  return invoke<string>('code_read_document', { path });
}

/** `code_find_paths` → `FileMatches` */
export function findPaths(query: string): Promise<FileMatches> {
  return invoke<FileMatches>('code_find_paths', { query });
}

export interface SearchFilesInput {
  path: string;
  query: string;
}

/** `code_search_files` → formatted source matches */
export function searchFiles(input: SearchFilesInput): Promise<string> {
  const { path, query } = input;
  return invoke<string>('code_search_files', { path, query });
}

export interface ProjectMatchesInput {
  projectRoot: string;
  directory: string;
  query: string;
}

/** `code_project_matches` → `ProjectMatches` */
export function projectMatches(input: ProjectMatchesInput): Promise<ProjectMatches> {
  const { projectRoot, directory, query } = input;
  return invoke<ProjectMatches>('code_project_matches', { projectRoot, directory, query });
}
