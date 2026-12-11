// Projects/files/search wrappers (B-F1: 10 firm commands) plus the
// RP-A9 platform origin seam. One-line typed `invoke` delegations;
// argument names are the Rust params in camelCase. The invoker is
// injectable for tests and defaults to the Tauri invoker. Callers
// mint any request-scoped ids fresh per attempt (B-S2) — bridge
// wrappers mint none. Account-plane calls never go through here;
// they use the runtime transport shim (B-S10).

import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type { OriginInfo } from '../shapes/catalog.ts';
import type {
  DirectoryPage,
  DocumentContent,
  FileContent,
  FileEntry,
  FindPathsPayload,
  ProjectInfo,
  SearchMode,
  SearchPayload,
} from '../shapes/project.ts';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

export function codeOpenFolder(
  args: { account: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ProjectInfo | null> {
  return invoke('code_open_folder', { account: args.account });
}

/** Native directory picker with no side effects (repo-picker parent choice). */
export function codePickDirectory(
  invoke: BridgeInvoke = defaultInvoke,
): Promise<string | null> {
  return invoke('code_pick_directory', {});
}

/** Create a new local git repo under `parent` and remember it most-recent. */
export function codeCreateRepo(
  args: { account: string; parent: string; name: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ProjectInfo> {
  return invoke('code_create_repo', { account: args.account, parent: args.parent, name: args.name });
}

export function codeRoot(
  args: { account: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<string | null> {
  return invoke('code_root', { account: args.account });
}

export function codeProjects(
  args: { account: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ProjectInfo[]> {
  return invoke('code_projects', { account: args.account });
}

export function codeReopenProject(
  args: { account: string; root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ProjectInfo> {
  return invoke('code_reopen_project', { account: args.account, root: args.root });
}

export function codeForgetProject(
  args: { account: string; root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ProjectInfo[]> {
  return invoke('code_forget_project', { account: args.account, root: args.root });
}

export function codeListFiles(
  args: { root: string; path?: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<FileEntry[]> {
  return invoke('code_list_files', { root: args.root, path: args.path });
}

export function codeListDirectory(
  args: { root: string; path?: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<DirectoryPage> {
  return invoke('code_list_directory', args);
}

export function codeReadFile(
  args: { root: string; path: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<FileContent> {
  return invoke('code_read_file', { root: args.root, path: args.path });
}

export interface SourceMatchWindow {
  startLine: number;
  lines: string[];
  clipped: boolean;
}

export function agentReadSourceMatch(
  args: { sessionId: string; path: string; line: number },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<SourceMatchWindow> {
  return invoke('agent_read_source_match', args);
}

export function codeReadDocument(
  args: { root: string; path: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<DocumentContent> {
  return invoke('code_read_document', { root: args.root, path: args.path });
}

export function codeFindPaths(
  args: { root: string; query: string; include?: string[] },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<FindPathsPayload> {
  return invoke('code_find_paths', {
    root: args.root,
    query: args.query,
    include: args.include,
  });
}

export function codeSearchFiles(
  args: {
    root: string;
    account?: string;
    query: string;
    mode?: SearchMode;
    include?: string[];
  },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<SearchPayload> {
  return invoke('code_search_files', {
    root: args.root,
    account: args.account,
    query: args.query,
    mode: args.mode,
    include: args.include,
  });
}

export function codeProjectMatches(
  args: {
    root: string;
    account?: string;
    query: string;
    mode?: SearchMode;
    include?: string[];
  },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<SearchPayload> {
  return invoke('code_project_matches', {
    root: args.root,
    account: args.account,
    query: args.query,
    mode: args.mode,
    include: args.include,
  });
}

/**
 * Platform seam (RP-A9/B-C13, not a `code_*` pin): validated backend
 * origin + source + opaque account hash for catalog cache identity.
 */
export function apiOriginInfo(
  args: { accountId: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<OriginInfo> {
  return invoke('api_origin_info', { accountId: args.accountId });
}
