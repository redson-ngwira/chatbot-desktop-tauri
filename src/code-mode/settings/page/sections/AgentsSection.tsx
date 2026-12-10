import { useEffect, useState } from 'react';
import { agentModels, type AgentModel } from '../../../bridge/ports/models.ts';
import { isTauriEnvironment } from '../../../app/tauriEnv.ts';
import { GroupCard, SettingRow, SettingText, SettingsSelect } from '../controls.tsx';
import { DEFAULT_AGENT_MODEL_ID } from '../preferences.ts';
import { useStoredSetting } from '../storedSetting.ts';

const DEFAULT = 'Redchats default';

export default function AgentsSection() {
  const [modelId, setModelId] = useStoredSetting(DEFAULT_AGENT_MODEL_ID, '');
  const [models, setModels] = useState<AgentModel[]>();
  const [error, setError] = useState<string>();
  const desktop = isTauriEnvironment();
  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void agentModels().then(
      (result) => { if (active) setModels(result.filter((model) => !model.unavailable)); },
      (failure: unknown) => { if (active) setError(String(failure)); },
    );
    return () => { active = false; };
  }, [desktop]);
  const available = models ?? [];
  const choices = available.map(({ id, label }) => ({
    id,
    name: label && available.filter((model) => model.label === label).length === 1 && label !== DEFAULT ? label : id,
  }));
  const current = choices.find((choice) => choice.id === modelId);
  return (
    <>
      <GroupCard label="Conversation">
        <SettingRow>
          <SettingText label="Default coding model" desc="Used when a Code composer opens. You can choose a different model from the composer." />
          {models ? <SettingsSelect label="Default coding model" value={current?.name ?? DEFAULT}
            options={[DEFAULT, ...choices.map((choice) => choice.name)]}
            onChange={(value) => setModelId(choices.find((choice) => choice.name === value)?.id ?? '')} />
            : <span className="cm-set-desc" role={error ? 'alert' : 'status'}>
              {error ?? (desktop ? 'Loading models…' : 'Available in Redchats Desktop')}
            </span>}
        </SettingRow>
      </GroupCard>
      <GroupCard label="Execution">
        <SettingRow>
          <SettingText label="Workspace access" desc="Agent file tools operate in the conversation’s workspace. Ask, Plan, and Debug are read-only." />
        </SettingRow>
        <SettingRow>
          <SettingText label="Multitask" desc="Delegate independent edits to separate Git worktrees and review the changes in the conversation before applying them." />
        </SettingRow>
      </GroupCard>
    </>
  );
}
