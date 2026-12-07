// Pure loaded-instruction derivation (F-09/F-17 loaded-detail half;
// per-file toggles are sequenced to PLAN F21-T7 on the session
// instruction-enable record — read-only legibility now). Derives
// per-source states, scope groups, the conditional-rule notice, and
// the exact-text candidate set from the bridge `ProjectContext`
// plus richer producer-supplied sources when present. No React/DOM.

import type { ProjectContext, ProjectSource } from '../bridge/shapes/project.ts';

export type InstructionScope = 'global' | 'workspace' | 'task';
export type InstructionSourceKind = 'instruction' | 'skill' | 'mcp' | 'hook';
export type InstructionSourceState = 'loaded' | 'skipped' | 'auth-needed' | 'failed';

export const SCOPE_ORDER: readonly InstructionScope[] = ['global', 'workspace', 'task'];
export const SCOPE_LABELS: Record<InstructionScope, string> = {
  global: 'Global',
  workspace: 'Workspace',
  task: 'Task',
};

/** A source as supplied by the bridge, enriched by any producer that knows more. */
export interface InstructionSourceInput extends ProjectSource {
  kind?: InstructionSourceKind;
  scope?: InstructionScope;
  state?: InstructionSourceState;
  reason?: string;
  /** `paths:` glob(s) this source declares as conditional (F-17). */
  conditionalPaths?: readonly string[];
  /** Whether a conditional rule matched the current target. */
  conditionalApplied?: boolean;
}

export interface InstructionSourceView {
  path: string;
  kind: InstructionSourceKind;
  scope: InstructionScope;
  state: InstructionSourceState;
  /** Verbatim producer reason (failure name, skipped cause…). */
  reason?: string;
  text: string;
  truncated: boolean;
  conditionalPaths: readonly string[];
  conditionalApplied: boolean;
}

export interface InstructionEnables {
  [path: string]: { enabled: boolean; digest?: string };
}

/** State label rendered in place (F-17/B11 verbatim forms). */
export function instructionStateLabel(source: InstructionSourceView): string {
  switch (source.state) {
    case 'loaded': return 'Loaded';
    case 'auth-needed': return 'Needs authentication';
    case 'failed': return source.reason ?? 'Failed to load';
    case 'skipped': return source.reason ?? 'Skipped';
  }
}

function conditionalPathsOf(text: string): string[] {
  const match = /^paths:\s*(.+)$/m.exec(text);
  if (match === null) return [];
  return (match[1] ?? '')
    .split(',')
    .map((part) => part.trim().replace(/^["']|["']$/g, ''))
    .filter((part) => part !== '');
}

/**
 * Derive per-source views. Producer state wins; a disabled-by-you
 * enable is a skipped source named verbatim; everything else from
 * the bridge context is loaded. Scope defaults to workspace (the
 * bridge speaks for this project only) unless a producer supplies
 * it — never guessed global/task.
 */
export function deriveInstructionSources(
  sources: readonly InstructionSourceInput[],
  enables: InstructionEnables = {},
): InstructionSourceView[] {
  return sources.map((source) => {
    const enable = enables[source.path];
    const disabled = enable !== undefined && enable.enabled === false;
    const declared = source.conditionalPaths ?? conditionalPathsOf(source.text);
    let state: InstructionSourceState = source.state ?? 'loaded';
    let reason = source.reason;
    if (disabled && state === 'loaded') {
      state = 'skipped';
      reason = 'skipped — disabled by you';
    }
    return {
      path: source.path,
      kind: source.kind ?? 'instruction',
      scope: source.scope ?? 'workspace',
      state,
      ...(reason !== undefined ? { reason } : {}),
      text: source.text,
      truncated: source.truncated,
      conditionalPaths: declared,
      conditionalApplied: source.conditionalApplied ?? false,
    };
  });
}

/** Bridge `ProjectContext` → views (all workspace/loaded unless enables say otherwise). */
export function deriveFromContext(
  context: ProjectContext,
  enables: InstructionEnables = {},
): InstructionSourceView[] {
  return deriveInstructionSources(context.sources, enables);
}

/** Groups in precedence presentation order; empty scopes omitted. */
export function groupByScope(
  sources: readonly InstructionSourceView[],
): Array<{ scope: InstructionScope; label: string; sources: InstructionSourceView[] }> {
  const groups: Array<{ scope: InstructionScope; label: string; sources: InstructionSourceView[] }> = [];
  for (const scope of SCOPE_ORDER) {
    const inScope = sources.filter((s) => s.scope === scope);
    if (inScope.length > 0) groups.push({ scope, label: SCOPE_LABELS[scope], sources: inScope });
  }
  return groups;
}

/** Count of sources actually loaded (footer, F-09). */
export function loadedCount(sources: readonly InstructionSourceView[]): number {
  return sources.filter((s) => s.state === 'loaded').length;
}

/**
 * "Conditional rules applied: …" notice (F-17 verbatim pattern).
 * Producer notices win verbatim; otherwise built from applied
 * globs. Unmatched conditional rules cost zero context and show
 * no notice (null).
 */
export function conditionalNotice(
  sources: readonly InstructionSourceView[],
  producerNotices: readonly string[] = [],
): string | null {
  const verbatim = producerNotices.find((n) => n.startsWith('Conditional rules applied:'));
  if (verbatim !== undefined) return verbatim;
  const applied: string[] = [];
  for (const source of sources) {
    if (source.conditionalApplied) applied.push(...source.conditionalPaths);
  }
  return applied.length > 0 ? `Conditional rules applied: ${applied.join(', ')}` : null;
}

/** Candidates for the exact-text inspector: loaded sources only, order preserved. */
export function exactTextCandidates(
  sources: readonly InstructionSourceView[],
): Array<{ path: string; text: string }> {
  return sources
    .filter((s) => s.state === 'loaded')
    .map((s) => ({ path: s.path, text: s.text }));
}
