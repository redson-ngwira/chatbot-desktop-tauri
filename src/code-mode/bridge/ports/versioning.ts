// Versioning wrappers (B-F1: 6 firm commands) plus the B-U5 leg A
// worktree-create wrapper. NOTE (B-U5 leg A): `codeWorktreeCreate`
// wraps a command that is NOT registered yet — it exists only if
// practices P14 ratifies worktree creation (rust RP-D7, before F8).
// Until that recorded ratification lands, this wrapper must not be
// called anywhere; it is present so the ratified surface is a
// one-line registration, not new bridge design. If P14 refuses,
// the wrapper and its command string are removed together.

import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type {
  GitActionRequest,
  GitActionResult,
  GitSummary,
  OpenPullRequestResult,
  PullRequestContext,
  WorktreeCreateRequest,
  WorktreeCreateResult,
  WorktreeInfo,
  WorktreeSwitchResult,
} from '../shapes/versioning.ts';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

export function codeGitStatus(
  args: { root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<GitSummary> {
  return invoke('code_git_status', { root: args.root });
}

export function codeGitAction(
  args: { root: string; action: GitActionRequest },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<GitActionResult> {
  return invoke('code_git_action', { root: args.root, action: args.action });
}

export function codePullRequestContext(
  args: { root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<PullRequestContext> {
  return invoke('code_pull_request_context', { root: args.root });
}

export function codeOpenPullRequest(
  args: { root: string; prNumber?: number },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<OpenPullRequestResult> {
  return invoke('code_open_pull_request', {
    root: args.root,
    prNumber: args.prNumber,
  });
}

export function codeWorktrees(
  args: { root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<WorktreeInfo[]> {
  return invoke('code_worktrees', { root: args.root });
}

export function codeSwitchWorktree(
  args: { root: string; target: string; editorDirty?: boolean },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<WorktreeSwitchResult> {
  return invoke('code_switch_worktree', {
    root: args.root,
    target: args.target,
    editorDirty: args.editorDirty,
  });
}

/**
 * B-U5 leg A (P14-conditional): UNREGISTERED until P14 ratifies.
 * Do not call yet — see file header.
 */
export function codeWorktreeCreate(
  args: WorktreeCreateRequest,
  invoke: BridgeInvoke = defaultInvoke,
): Promise<WorktreeCreateResult> {
  return invoke('code_worktree_create', {
    root: args.root,
    name: args.name,
    branch: args.branch,
    baseRef: args.baseRef,
  });
}
