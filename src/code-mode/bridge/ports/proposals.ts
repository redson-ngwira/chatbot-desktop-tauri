// Proposals & project-context wrappers (B-F1: 6 firm commands;
// B-F5 preserves `ProjectContext`/`notices` exactly). One-line
// typed `invoke` delegations with camelCase Rust params. Tickets
// and ids pass by value; bridge is stateless (B-S11).

import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type { ProjectContext } from '../shapes/project.ts';
import type {
  ChangesPayload,
  RecordView,
  StageResult,
} from '../shapes/proposal.ts';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/** `after` absent/null stages a deletion (`None` in Rust). */
export function codeStageDocument(
  args: { account: string; root: string; id: string; path: string; after?: string | null },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<StageResult> {
  return invoke('code_stage_document', {
    account: args.account,
    root: args.root,
    id: args.id,
    path: args.path,
    after: args.after,
  });
}

export function codeChanges(
  args: { account: string; root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ChangesPayload> {
  return invoke('code_changes', { account: args.account, root: args.root });
}

/** Apply one staged proposal (apply is review-side, not approval). */
export function codeReview(
  args: { account: string; root: string; id: string; revision: number },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<RecordView> {
  return invoke('code_review', {
    account: args.account,
    root: args.root,
    id: args.id,
    revision: args.revision,
  });
}

export function codeUndo(
  args: { account: string; root: string; id: string; revision: number },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<RecordView> {
  return invoke('code_undo', {
    account: args.account,
    root: args.root,
    id: args.id,
    revision: args.revision,
  });
}

export function codeForgetEdit(
  args: { account: string; root: string; id: string; revision: number },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<RecordView> {
  return invoke('code_forget_edit', {
    account: args.account,
    root: args.root,
    id: args.id,
    revision: args.revision,
  });
}

/** `code_stage_hunks` result: the (possibly new) staged record identity. */
export interface StageHunksResult {
  id: string;
  revision: number;
}

/**
 * Stage partial content for one journal record containing only the
 * kept hunks (`keepHunks` = 0-based indices into the record diff's
 * hunks) of its current diff. Whole-record accept/reject stay with
 * `codeReview`/`codeForgetEdit`/`codeUndo`.
 */
export function codeStageHunks(
  args: { account: string; root: string; id: string; revision: number; keepHunks: number[] },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<StageHunksResult> {
  return invoke('code_stage_hunks', {
    account: args.account,
    root: args.root,
    id: args.id,
    revision: args.revision,
    keepHunks: args.keepHunks,
  });
}

export function codeProjectContext(
  args: { root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ProjectContext> {
  return invoke('code_project_context', { root: args.root });
}
