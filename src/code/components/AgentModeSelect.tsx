import { CodeXml } from 'lucide-react';
import type { AgentMode } from '../agentMode';

export default function AgentModeSelect({ mode, disabled, onMode }: {
  mode: AgentMode;
  disabled: boolean;
  onMode: (mode: AgentMode) => void;
}) {
  return (
    <label className="code-model-select">
      <CodeXml size={14} aria-hidden />
      <select aria-label="Agent mode" value={mode} disabled={disabled}
        onChange={(event) => onMode(event.target.value as AgentMode)}>
        <option value="ask">Ask</option>
        <option value="plan">Plan</option>
        <option value="build">Build</option>
      </select>
    </label>
  );
}
