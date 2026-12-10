// Plan document wrappers (host contract agent_plan_get/save). One
// saved markdown plan per session id; `get` resolves null when no
// plan exists yet for the session. Only the `main` webview may
// invoke (host label gate).
import { invoke as tauriInvoke } from '@tauri-apps/api/core';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/** One saved plan document (`updatedAt` is the host's timestamp string). */
export interface AgentPlan {
  sessionId: string;
  title: string;
  markdown: string;
  updatedAt: string;
}

export function agentPlanGet(
  args: { sessionId: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<AgentPlan | null> {
  return invoke('agent_plan_get', { sessionId: args.sessionId });
}

export function agentPlanSave(
  args: { sessionId: string; title: string; markdown: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<AgentPlan> {
  return invoke('agent_plan_save', {
    sessionId: args.sessionId,
    title: args.title,
    markdown: args.markdown,
  });
}
