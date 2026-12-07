// Read-only spawn + model-call policy seam (S2-19; review R-13/R-22,
// T-05 billable leg). Spawning rides the landed subagents.ts
// reserve/preflight seam with a read-only descriptor. The model-call
// POLICY is pure and default-deny: billable legs require an explicit
// user gesture AND an authorised B-LIVE window, capped by maxCalls.
// This module performs no model call itself — the coordinator the
// caller supplies does; without a window the seam refuses (or runs a
// caller-supplied non-billable scripted policy), never silently live.
import type { DescriptorSnapshot, ExtendedDelegationCapabilities } from '../../../bridge/shapes/delegation.ts';
import type { AgentMode } from '../../../bridge/shapes/run.ts';
import type { TaskRecord } from '../../record/schema.ts';
import {
  makeDescriptorSnapshot, preflightSubagentSpawn, spawnSubagent,
  type SpawnSubagentResult,
} from '../tools/subagents.ts';
import type { TaskRunCoordinator } from '../run/send.ts';
import type { QueueKind } from '../../../bridge/shapes/delegation.ts';

/** Read-only tool kinds (recovery allowlist / parallel-read set). */
export const READ_ONLY_TOOLS = [
  'list_files', 'read_file', 'read_document', 'find_paths',
  'search_files', 'project_matches', 'git_status', 'project_context',
] as const;
export function isReadOnlyTool(name: string): boolean {
  return (READ_ONLY_TOOLS as readonly string[]).includes(name);
}
export type ReadOnlyToolFilterResult =
  | { ok: true; tools: string[] }
  | { ok: false; reason: string };
/** Requested filters must stay inside the read-only set (deduped). */
export function validateReadOnlyToolFilter(filter?: readonly string[]): ReadOnlyToolFilterResult {
  const requested = filter === undefined ? [...READ_ONLY_TOOLS] : [...new Set(filter)];
  for (const tool of requested) {
    if (!isReadOnlyTool(tool)) return { ok: false, reason: `Tool "${tool}" is not read-only; a read-only spawn refuses write-capable tools.` };
  }
  return { ok: true, tools: requested };
}

// --- Model-call policy (recorded {modelId, maxCalls, billable}) ---

export interface ModelCallPolicy {
  modelId: string; maxCalls: number; billable: boolean; purpose?: string;
}
export interface ModelCallAuthorization {
  /** The user's explicit gesture for this call (button press / send). */
  explicitUserGesture?: boolean;
  /** An authorised live (B-LIVE) window is currently open. */
  liveWindow?: boolean;
  callsSoFar?: number;
}
export type ModelCallAllowedVerdict = { allowed: true; billable: boolean; remainingCalls: number; reason: string };
export type ModelCallVerdict = ModelCallAllowedVerdict | { allowed: false; billable: boolean; reason: string };

/**
 * Policy table (default deny): invalid policy or exhausted cap always
 * refuse; non-billable (scripted/keyless) legs run under the cap;
 * billable legs additionally require BOTH an explicit user gesture
 * AND a B-LIVE window — each missing flag is a named refusal.
 */
export function evaluateModelCallPolicy(policy: ModelCallPolicy, auth: ModelCallAuthorization = {}): ModelCallVerdict {
  const billable = policy?.billable === true;
  if (policy === null || typeof policy !== 'object' || typeof policy.modelId !== 'string' || policy.modelId === '') {
    return { allowed: false, billable, reason: 'model-call-policy-invalid: modelId is required' };
  }
  if (!Number.isInteger(policy.maxCalls) || policy.maxCalls < 1) {
    return { allowed: false, billable, reason: 'model-call-policy-invalid: maxCalls must be a positive integer' };
  }
  const callsSoFar = Math.max(0, Math.floor(auth.callsSoFar ?? 0));
  if (callsSoFar >= policy.maxCalls) {
    return { allowed: false, billable, reason: `model-call-cap-exceeded: ${callsSoFar} of ${policy.maxCalls} calls already used` };
  }
  const remainingCalls = policy.maxCalls - callsSoFar;
  if (!billable) return { allowed: true, billable, remainingCalls, reason: 'non-billable scripted/keyless leg under cap' };
  if (auth.explicitUserGesture !== true) {
    return { allowed: false, billable, reason: 'billable-model-call-requires-explicit-user-gesture' };
  }
  if (auth.liveWindow !== true) {
    return { allowed: false, billable, reason: 'billable-model-call-requires-b-live-window' };
  }
  return { allowed: true, billable, remainingCalls, reason: 'billable leg authorised by explicit gesture inside a B-LIVE window' };
}
export function requireModelCallAllowed(policy: ModelCallPolicy, auth: ModelCallAuthorization = {}): ModelCallAllowedVerdict {
  const verdict = evaluateModelCallPolicy(policy, auth);
  if (!verdict.allowed) throw new Error(verdict.reason);
  return verdict;
}
/** R-13/T-05 named policy: one user-pressed review call, billable. */
export function reviewModelCallPolicy(modelId: string): ModelCallPolicy {
  return { modelId, maxCalls: 1, billable: true, purpose: 'review-pass' };
}
/** R-22 named policy: this one user-pressed generation call only. */
export function commitMessageModelCallPolicy(modelId: string): ModelCallPolicy {
  return { modelId, maxCalls: 1, billable: true, purpose: 'commit-message' };
}
/** Scripted/keyless fixture leg (never billable, still capped). */
export function scriptedModelCallPolicy(modelId: string, maxCalls = 1): ModelCallPolicy {
  return { modelId, maxCalls, billable: false, purpose: 'scripted' };
}

// --- Read-only spawn through the landed reserve/preflight seam ---

export interface ReadOnlyDescriptorOverrides {
  modelId?: string; provider?: string; effort?: string; persona?: string;
  toolFilter?: readonly string[];
}
/** Versioned read-only descriptor (default filter = READ_ONLY_TOOLS). */
export function readOnlyDescriptor(overrides: ReadOnlyDescriptorOverrides = {}): DescriptorSnapshot {
  return makeDescriptorSnapshot({
    ...(overrides.provider !== undefined ? { provider: overrides.provider } : {}),
    ...(overrides.modelId !== undefined ? { model: overrides.modelId } : {}),
    ...(overrides.effort !== undefined ? { effort: overrides.effort } : {}),
    ...(overrides.persona !== undefined ? { persona: overrides.persona } : {}),
    toolFilter: [...(overrides.toolFilter ?? READ_ONLY_TOOLS)],
  });
}

export interface ReadOnlySpawnPreflightInput {
  parent: TaskRecord;
  capabilities: ExtendedDelegationCapabilities;
  policy: ModelCallPolicy;
  authorization?: ModelCallAuthorization;
  toolFilter?: readonly string[];
  descriptor?: ReadOnlyDescriptorOverrides;
  modelTools?: boolean;
  activeChildren?: number;
}
export type ReadOnlySpawnPreflight =
  | { ok: true; policy: ModelCallAllowedVerdict; descriptor: DescriptorSnapshot; depthFloor: number }
  | { ok: false; reason: string; policy: ModelCallVerdict };

/** Policy + read-only filter + subagent preflight; creates nothing. */
export function preflightReadOnlySpawn(input: ReadOnlySpawnPreflightInput): ReadOnlySpawnPreflight {
  const policy = evaluateModelCallPolicy(input.policy, input.authorization ?? {});
  if (!policy.allowed) return { ok: false, reason: policy.reason, policy };
  const filter = validateReadOnlyToolFilter(input.toolFilter ?? input.descriptor?.toolFilter);
  if (!filter.ok) return { ok: false, reason: filter.reason, policy };
  const descriptor = readOnlyDescriptor({ ...input.descriptor, modelId: input.descriptor?.modelId ?? input.policy.modelId, toolFilter: filter.tools });
  const preflight = preflightSubagentSpawn({
    parent: input.parent, descriptor, capabilities: input.capabilities,
    modelTools: input.modelTools, activeChildren: input.activeChildren,
  });
  if (!preflight.ok) return { ok: false, reason: preflight.reason, policy };
  return { ok: true, policy, descriptor, depthFloor: preflight.depthFloor };
}

export interface SpawnReadOnlySubagentInput extends Omit<ReadOnlySpawnPreflightInput, 'capabilities'> {
  childId: string; through: number; prompt: string;
  capabilities: ExtendedDelegationCapabilities;
  persist?: (task: TaskRecord) => Promise<void>;
  onAcquire?: (depthFloor: number) => void; onRelease?: () => void;
  coordinator?: Pick<TaskRunCoordinator, 'send' | 'running'>; queue?: QueueKind;
  mode: AgentMode; root: string; accountId: string;
}
export interface SpawnReadOnlyResult extends SpawnSubagentResult {
  readOnly: true; policy: ModelCallVerdict; descriptor?: DescriptorSnapshot;
}

/**
 * Spawn a read-only child (fork-based, result-only return). Refusals
 * (policy, write tool, preflight) create and persist nothing; the
 * billable leg never reaches the coordinator without the B-LIVE gate.
 */
export async function spawnReadOnlySubagent(input: SpawnReadOnlySubagentInput): Promise<SpawnReadOnlyResult> {
  const preflight = preflightReadOnlySpawn(input);
  if (!preflight.ok) {
    return { ok: false, reason: preflight.reason, childTask: input.parent, readOnly: true, policy: preflight.policy };
  }
  const spawned = await spawnSubagent({
    parent: input.parent, childId: input.childId, through: input.through,
    descriptor: preflight.descriptor, prompt: input.prompt,
    capabilities: input.capabilities, modelTools: input.modelTools,
    activeChildren: input.activeChildren, persist: input.persist,
    onAcquire: input.onAcquire, onRelease: input.onRelease,
    coordinator: input.coordinator, queue: input.queue,
    mode: input.mode, root: input.root, accountId: input.accountId,
  });
  return { ...spawned, readOnly: true, policy: preflight.policy, descriptor: preflight.descriptor };
}
