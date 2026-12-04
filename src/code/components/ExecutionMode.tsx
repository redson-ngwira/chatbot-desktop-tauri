import { ShieldCheck } from 'lucide-react';
import type { ExecutionPermissions } from '../execution';

interface Props {
  permissions: ExecutionPermissions;
  checksAvailable: boolean;
  disabled: boolean;
  onChange: (permissions: ExecutionPermissions) => void;
}

const modes = {
  ask: { stageEdits: false, runChecks: false },
  stage: { stageEdits: true, runChecks: false },
  checks: { stageEdits: false, runChecks: true },
  automatic: { stageEdits: true, runChecks: true },
};

export default function ExecutionMode({ permissions, checksAvailable, disabled, onChange }: Props) {
  const mode = permissions.stageEdits
    ? permissions.runChecks ? 'automatic' : 'stage'
    : permissions.runChecks ? 'checks' : 'ask';
  const description = {
    ask: 'Ask before staging edits or running isolated commands.',
    stage: 'Stage edits automatically. Applying them still takes a review.',
    checks: 'Run available isolated commands automatically. Ask before staging edits.',
    automatic: 'Stage edits and run isolated commands automatically. Applying edits still takes a review.',
  }[mode];

  return (
    <label className="code-model-select code-execution-mode" title={description}>
      <ShieldCheck size={14} aria-hidden />
      <select
        aria-label="Task approval mode"
        aria-description={description}
        disabled={disabled}
        value={mode}
        onChange={(event) => onChange(modes[event.target.value as keyof typeof modes])}
      >
        <option value="ask">Ask first</option>
        <option value="stage">Auto-stage edits</option>
        <option value="checks" disabled={!checksAvailable}>Run checks automatically</option>
        <option value="automatic" disabled={!checksAvailable}>Stage and check automatically</option>
      </select>
    </label>
  );
}
