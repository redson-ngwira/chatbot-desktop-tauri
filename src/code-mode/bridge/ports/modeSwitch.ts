// Mode-switch proposal wrappers (host contract
// agent_decide_mode_switch / agent_mode_switch_preference*).
// The host turn pauses on a model SwitchMode proposal; these calls
// resolve it. Preference: 'always-ask' (default, timed card),
// 'ask-once' (ask in the first session that proposes, then switch
// automatically), 'auto-switch' (never show the card).
import { invoke as tauriInvoke } from '@tauri-apps/api/core';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

export type ModeSwitchPreference = 'always-ask' | 'ask-once' | 'auto-switch';
export type ModeSwitchDecision = 'switch' | 'skip';

export function agentDecideModeSwitch(
  args: { sessionId: string; decision: ModeSwitchDecision },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<boolean> {
  return invoke('agent_decide_mode_switch', { sessionId: args.sessionId, decision: args.decision });
}

export function agentModeSwitchPreferenceGet(
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ModeSwitchPreference> {
  return invoke('agent_mode_switch_preference_get');
}

export function agentModeSwitchPreferenceSet(
  preference: ModeSwitchPreference,
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ModeSwitchPreference> {
  return invoke('agent_mode_switch_preference_set', { preference });
}
