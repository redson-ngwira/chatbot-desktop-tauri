// Pure approval-prompt builder (B-F3, V-10). Runs immediately before
// a tool execute call in session's flow and issues no command:
// approval remains a blocking request, never a notification. The
// option table literals are pinned by goldens (A-09) and map to
// session D5 waiter outcomes; the Rust `Decision` each outcome
// carries (when any) is the only decision spelling the host accepts.

import type { Decision, ToolKind } from './shapes/run.ts';

/** Session D5 waiter outcome ids (first resolution wins, session-owned). */
export type ApprovalWaiterOutcome =
  | 'approve-once'
  | 'scoped-grant'
  | 'decline-with-reason'
  | 'skip';

/** Facts the builder needs; `path`/`program` label the concrete target. */
export interface ApprovalFacts {
  tool: string;
  kind: ToolKind;
  path?: string;
  program?: string;
  argsPrefix?: string[];
}

export interface ApprovalOption {
  id: ApprovalWaiterOutcome;
  /** Pinned display literal (V-10). */
  label: string;
  /** Rust decision for `code_execute_tool`; null = no execute decision. */
  decision: Decision | null;
  /** True only for decline-with-reason (session collects the reason). */
  requiresReason: boolean;
}

export interface ApprovalPrompt {
  prompt: string;
  detail: string;
  options: ApprovalOption[];
}

const APPROVE_ONCE: ApprovalOption = {
  id: 'approve-once',
  label: 'Approve once',
  decision: 'once',
  requiresReason: false,
};

/** Scoped grant exists only where a key-scoped grant key can exist. */
const SCOPED_GRANT: ApprovalOption = {
  id: 'scoped-grant',
  label: 'Approve for this path or program',
  decision: 'always',
  requiresReason: false,
};

const DECLINE: ApprovalOption = {
  id: 'decline-with-reason',
  label: 'Decline with reason',
  decision: 'decline',
  requiresReason: true,
};

/** Skip resolves the waiter session-side (stop / resolved elsewhere). */
const SKIP: ApprovalOption = {
  id: 'skip',
  label: 'Skip',
  decision: null,
  requiresReason: false,
};

/**
 * Build the prompt/detail/options for one tool kind. Reads never
 * carry the scoped-grant option (no grant key exists for them);
 * edits and checks always do. The builder is requirement-agnostic:
 * session asks only when the prepared ticket needs approval.
 */
export function buildApprovalPrompt(facts: ApprovalFacts): ApprovalPrompt {
  const options =
    facts.kind === 'read'
      ? [APPROVE_ONCE, DECLINE, SKIP]
      : [APPROVE_ONCE, SCOPED_GRANT, DECLINE, SKIP];
  switch (facts.kind) {
    case 'edit': {
      const target = facts.path ?? 'a file';
      return {
        prompt: `Stage an edit to ${target}?`,
        detail: `${facts.tool} proposes a change to ${target}. It is staged for review, not applied to disk, until the change is reviewed.`,
        options,
      };
    }
    case 'check': {
      const program = facts.program ?? facts.tool;
      const argv = facts.argsPrefix?.length
        ? ` ${facts.argsPrefix.join(' ')}`
        : '';
      return {
        prompt: `Run ${program}${argv}?`,
        detail: `${facts.tool} will run ${program}${argv} as a project check. Its output is captured as evidence.`,
        options,
      };
    }
    case 'read':
      return {
        prompt: `Run ${facts.tool}?`,
        detail: `${facts.tool} is a read-only tool call.`,
        options,
      };
  }
}
