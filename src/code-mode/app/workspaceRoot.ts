// Single frontend source of truth for the selected workspace root.
//
// Resolution order: (a) the host's most-recent remembered project
// (`code_root`, when an account is configured and one is set), else
// (b) `agent_current_dir` as the initial default before any
// selection. Picking/selecting/forgetting a folder updates this
// store and notifies subscribers, so every root-scoped surface
// (data source folder/cwd, projectScope loaders, canvas/terminal/
// PR hosts, @-mention files, settings context, sidebar/empty-chat
// labels) follows the selection instead of the process cwd.
// The invoker is injectable for tests and defaults to the Tauri
// invoker; outside Tauri resolution rejects and picking is a no-op.
import { useEffect, useState } from 'react';
import {
  codeForgetProject, codeOpenFolder, codeProjects, codeReopenProject, codeRoot,
} from '../bridge/ports/projects.ts';
import { agentCurrentDir } from '../bridge/ports/preview.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import type { ProjectInfo } from '../bridge/shapes/project.ts';
import { nextRootAfterForget } from '../sidebar/model.ts';
import { defaultInvoke, isTauriEnvironment } from './tauriEnv.ts';

export interface WorkspaceState {
  root: string | null;
  leaf: string | null;
  projects: ProjectInfo[];
  version: number;
}

/** Leaf folder name for a root path (full path when no leaf exists). */
export function workspaceLeaf(path: string): string {
  const leaf = path.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
  return leaf !== undefined && leaf.trim() !== '' ? leaf : path;
}

let accountId: string | null = null;
let currentRoot: string | null = null;
let projectsCache: ProjectInfo[] = [];
let version = 0;
let generation = 0;
let resolvePromise: Promise<string> | null = null;
let projectsPromise: Promise<ProjectInfo[]> | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  version += 1;
  for (const listener of [...listeners]) {
    try { listener(); } catch { /* a bad subscriber must not block others */ }
  }
}

export function subscribeWorkspaceRoot(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getWorkspaceState(): WorkspaceState {
  return {
    root: currentRoot,
    leaf: currentRoot !== null ? workspaceLeaf(currentRoot) : null,
    projects: projectsCache.map((p) => ({ ...p })),
    version,
  };
}

export function getWorkspaceRoot(): string | null {
  return currentRoot;
}

export function getWorkspaceAccount(): string | null {
  return accountId;
}

/**
 * Thread the host account id (CodeApp prop) into the store. Changing
 * the account drops the cached root/projects so the next resolve
 * re-reads `code_root` under the new account.
 */
export function configureWorkspaceAccount(account: string | null | undefined): void {
  const next = typeof account === 'string' && account.trim() !== '' ? account.trim() : null;
  if (next === accountId) return;
  accountId = next;
  currentRoot = null;
  projectsCache = [];
  resolvePromise = null;
  projectsPromise = null;
  generation += 1;
  notify();
}

function accountFor(account?: string): string | null {
  return typeof account === 'string' && account.trim() !== '' ? account.trim() : accountId;
}

function invokerFor(invoke?: BridgeInvoke): BridgeInvoke | undefined {
  if (invoke) return invoke;
  return isTauriEnvironment() ? defaultInvoke : undefined;
}

/** True when the native folder picker can really run (Tauri + account). */
export function canPickWorkspaceFolder(account?: string | null): boolean {
  const acct = typeof account === 'string' && account.trim() !== '' ? account.trim() : accountId;
  return acct !== null && isTauriEnvironment();
}

/** Set the selected root synchronously and notify subscribers. */
export function setWorkspaceRoot(root: string | null, force = false): void {
  const next = typeof root === 'string' && root.trim() !== '' ? root : null;
  if (next === currentRoot && !force) return;
  currentRoot = next;
  resolvePromise = next !== null ? Promise.resolve(next) : null;
  generation += 1;
  notify();
}

function rememberProject(info: ProjectInfo): void {
  projectsCache = [info, ...projectsCache.filter((p) => p.path !== info.path)];
}

/**
 * Resolve the workspace root: cached selection first, then host
 * `code_root` (remembered most-recent project) when an account is
 * configured, then the `agent_current_dir` fallback. Failures are
 * not cached (the next call retries), except that a successful
 * fallback becomes the cached initial default until a selection
 * replaces it. `account` overrides the configured account.
 */
export function resolveWorkspaceRoot(invoke?: BridgeInvoke, account?: string): Promise<string> {
  if (currentRoot !== null) return Promise.resolve(currentRoot);
  resolvePromise ??= (async (): Promise<string> => {
    const inv = invokerFor(invoke);
    if (!inv) throw new Error('Workspace root is only available in the desktop app');
    const gen = generation;
    const acct = accountFor(account);
    if (acct !== null) {
      try {
        const remembered: unknown = await codeRoot({ account: acct }, inv);
        if (typeof remembered === 'string' && remembered.trim() !== '' && generation === gen) {
          currentRoot = remembered;
          resolvePromise = Promise.resolve(remembered);
          notify();
          return remembered;
        }
      } catch { /* no remembered root (or host refused): cwd fallback below */ }
    }
    const dir: unknown = await agentCurrentDir(inv);
    if (typeof dir !== 'string' || dir.trim() === '') {
      throw new Error('Workspace root is only available in the desktop app');
    }
    if (generation === gen) {
      currentRoot = dir;
      resolvePromise = Promise.resolve(dir);
      notify();
    }
    return dir;
  })().catch((error: unknown) => {
    resolvePromise = null;
    throw error;
  });
  return resolvePromise;
}

/** Remembered projects from the host (most-recent-first); [] without an account. */
export async function loadRememberedProjects(
  invoke?: BridgeInvoke, account?: string,
): Promise<ProjectInfo[]> {
  const acct = accountFor(account);
  if (acct === null) return projectsCache.map((p) => ({ ...p }));
  const inv = invokerFor(invoke);
  if (!inv) return projectsCache.map((p) => ({ ...p }));
  projectsPromise ??= (async (): Promise<ProjectInfo[]> => {
    try {
      const list = await codeProjects({ account: acct }, inv);
      projectsCache = (Array.isArray(list) ? list : [])
        .filter((p) => p && typeof p.path === 'string' && typeof p.name === 'string')
        .map((p) => ({ path: p.path, name: p.name }));
      notify();
      return projectsCache;
    } finally {
      projectsPromise = null;
    }
  })();
  return (await projectsPromise).map((p) => ({ ...p }));
}

/**
 * Open the native folder picker (`code_open_folder`) and adopt the
 * pick as the workspace root. Cancelling (null) is a no-op: the
 * current root/projects are untouched and no error is raised.
 */
export async function pickWorkspaceFolder(
  invoke?: BridgeInvoke, account?: string,
): Promise<ProjectInfo | null> {
  const acct = accountFor(account);
  const inv = invokerFor(invoke);
  if (acct === null || !inv) return null;
  const picked = await codeOpenFolder({ account: acct }, inv);
  if (!picked || typeof picked.path !== 'string' || picked.path.trim() === '') return null;
  const info: ProjectInfo = { path: picked.path, name: typeof picked.name === 'string' && picked.name !== '' ? picked.name : workspaceLeaf(picked.path) };
  rememberProject(info);
  setWorkspaceRoot(info.path, true);
  return info;
}

/**
 * Make a remembered project the current workspace (host
 * `code_reopen_project` revalidates + records it most-recent).
 * Without an invoker/account this only updates the local store.
 * Host rejections propagate and leave the root unchanged.
 */
export async function selectWorkspaceProject(
  project: ProjectInfo, invoke?: BridgeInvoke, account?: string,
): Promise<ProjectInfo> {
  const acct = accountFor(account);
  const inv = invokerFor(invoke);
  if (acct === null || !inv) {
    rememberProject(project);
    setWorkspaceRoot(project.path, true);
    return project;
  }
  const info = await codeReopenProject({ account: acct, root: project.path }, inv);
  rememberProject(info);
  setWorkspaceRoot(info.path, true);
  return info;
}

/**
 * Forget a remembered project (`code_forget_project`). When the
 * forgotten project was current, the root falls to the next
 * remembered project (or clears, so the next resolve re-reads the
 * cwd fallback). Returns the remaining projects.
 */
export async function forgetWorkspaceProject(
  project: ProjectInfo, invoke?: BridgeInvoke, account?: string,
): Promise<ProjectInfo[]> {
  const acct = accountFor(account);
  const inv = invokerFor(invoke);
  let remaining: ProjectInfo[];
  if (acct === null || !inv) {
    remaining = projectsCache.filter((p) => p.path !== project.path);
  } else {
    const list = await codeForgetProject({ account: acct, root: project.path }, inv);
    remaining = (Array.isArray(list) ? list : [])
      .filter((p) => p && typeof p.path === 'string' && typeof p.name === 'string')
      .map((p) => ({ path: p.path, name: p.name }));
  }
  projectsCache = remaining;
  currentRoot = nextRootAfterForget(remaining, project.path, currentRoot);
  resolvePromise = currentRoot !== null ? Promise.resolve(currentRoot) : null;
  generation += 1;
  notify();
  return remaining.map((p) => ({ ...p }));
}

/** Reactive workspace snapshot for components (re-renders on change). */
export function useWorkspaceState(): WorkspaceState {
  const [state, setState] = useState<WorkspaceState>(() => getWorkspaceState());
  useEffect(
    () => subscribeWorkspaceRoot(() => setState(getWorkspaceState())),
    [],
  );
  return state;
}

/** Test seam: drop account/root/projects/promises/listeners entirely. */
export function resetWorkspaceRootForTest(): void {
  accountId = null;
  currentRoot = null;
  projectsCache = [];
  resolvePromise = null;
  projectsPromise = null;
  generation += 1;
  listeners.clear();
  version += 1;
}
