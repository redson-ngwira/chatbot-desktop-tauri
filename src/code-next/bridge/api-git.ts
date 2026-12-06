/**
 * Typed Tauri bridge for Code mode — git, pull request and worktree
 * wrappers (split from `api.ts` by domain; command names and argument
 * shapes unchanged).
 */
import { invoke } from '@tauri-apps/api/core';
import type {
  GitAction,
  GitResult,
  GitScope,
  GitSummary,
  PullRequestContext,
  PullRequestRequest,
  Worktree,
  WorktreeAction,
  WorktreeScope,
} from './types';

/* ------------------------------------------------------------------ */
/* Git and pull requests (`git.rs`, `git/actions.rs`, `git/pull_request.rs`) */
/* ------------------------------------------------------------------ */

/** `code_git_status` → `GitSummary` */
export function gitStatus(staged: boolean): Promise<GitSummary> {
  return invoke<GitSummary>('code_git_status', { staged });
}

export interface GitActionInput {
  scope: GitScope;
  action: GitAction;
}

/** `code_git_action` → `GitResult` */
export function gitAction(input: GitActionInput): Promise<GitResult> {
  const { scope, action } = input;
  return invoke<GitResult>('code_git_action', { scope, action });
}

/** `code_pull_request_context` → `PullRequestContext` */
export function pullRequestContext(scope: GitScope): Promise<PullRequestContext> {
  return invoke<PullRequestContext>('code_pull_request_context', { scope });
}

export interface OpenPullRequestInput {
  scope: GitScope;
  request: PullRequestRequest;
  publish: boolean;
}

/** `code_open_pull_request` → human-readable handoff message */
export function openPullRequest(input: OpenPullRequestInput): Promise<string> {
  const { scope, request, publish } = input;
  return invoke<string>('code_open_pull_request', { scope, request, publish });
}

/* ------------------------------------------------------------------ */
/* Worktrees (`worktrees/mod.rs`)                                      */
/* ------------------------------------------------------------------ */

/** `code_worktrees` → `Worktree[]` */
export function listWorktrees(scope: WorktreeScope): Promise<Worktree[]> {
  return invoke<Worktree[]>('code_worktrees', { scope });
}

export interface SwitchWorktreeInput {
  scope: WorktreeScope;
  action: WorktreeAction;
}

/** `code_switch_worktree` → root path of the selected worktree */
export function switchWorktree(input: SwitchWorktreeInput): Promise<string> {
  const { scope, action } = input;
  return invoke<string>('code_switch_worktree', { scope, action });
}
