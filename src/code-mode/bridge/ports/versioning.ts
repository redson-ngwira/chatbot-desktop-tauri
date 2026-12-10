// Versioning wrappers (B-F1: 6 firm commands) plus the B-U5 leg A
// worktree-create wrapper. P14 was RATIFIED 2026-12-08 (see
// docs/decisions/2026-12-06-worktree-creation-contract.md) and
// `code_worktree_create` is registered host-side against that
// contract verbatim.

import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type {
  CreatePullRequest,
  CreatedPullRequest,
  GitActionRequest,
  GitActionResult,
  GitSummary,
  OpenPullRequestResult,
  PullRequestContext,
  PullRequestDetails,
  PullRequestRow,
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

export function codeListPullRequests(
  args: { root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<PullRequestRow[]> {
  return invoke('code_list_pull_requests', args);
}

export function codeCreatePullRequest(
  args: { root: string; request: CreatePullRequest },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<CreatedPullRequest> {
  return invoke('code_create_pull_request', args);
}

export function codePullRequestDetails(
  args: { root: string; repository: string; number: number },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<PullRequestDetails> {
  return invoke('code_pull_request_details', args);
}

export function codeBrowsePullRequest(
  args: { root: string; repository: string; prNumber?: number; baseBranch?: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<void> {
  return invoke('code_browse_pull_request', args);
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

/** B-U5 leg A (P14, ratified 2026-12-08): registered host-side. */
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
