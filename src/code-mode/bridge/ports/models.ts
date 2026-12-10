// Agent model list wrapper (host contract agent_models). One-line
// typed `invoke` delegation mirroring the neighbouring ports: the
// invoker is injectable for tests and host rejections propagate
// unchanged (no fabricated fallback list). Only the `main` webview
// may invoke (host label gate, B-S12).
import { invoke as tauriInvoke } from '@tauri-apps/api/core';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/** Mirror of Rust `ModelInfo` (crates/protocol); `facts`/`unavailable`
 * are omitted by serde when absent. */
export interface AgentModel {
  id: string;
  label: string;
  facts?: string;
  unavailable?: string;
}

/** Backend model list served by the host (`agent_models` {}). */
export function agentModels(
  invoke: BridgeInvoke = defaultInvoke,
): Promise<AgentModel[]> {
  return invoke('agent_models', {});
}

/** Display labels for a model list (label, falling back to id), de-duplicated. */
export function modelLabels(models: readonly AgentModel[]): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const model of models) {
    const label = model.label?.trim() ? model.label : model.id;
    if (!label || seen.has(label)) continue;
    seen.add(label);
    labels.push(label);
  }
  return labels;
}
