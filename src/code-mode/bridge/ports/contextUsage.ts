// Context-usage host wrapper (`agent_context_usage` in
// src-tauri/src/agent/context_usage.rs): measured prompt-part
// breakdown for the composer ring/tray.
import { invoke as tauriInvoke } from '@tauri-apps/api/core';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

export interface UsageSection {
  key: string;
  label: string;
  tokens: number;
  bytes: number;
}

export interface ContextUsage {
  windowTokens: number | null;
  totalTokens: number;
  percent: number | null;
  sections: UsageSection[];
  conversationMessages: number;
  ruleFiles: string[];
  skillNames: string[];
}

export function agentContextUsage(
  args: { root: string; sessionId?: string | null; model?: string | null },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ContextUsage> {
  return invoke('agent_context_usage', {
    root: args.root, sessionId: args.sessionId ?? null, model: args.model ?? null,
  });
}
