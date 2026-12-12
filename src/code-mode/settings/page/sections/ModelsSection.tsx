import { useEffect, useState } from 'react';
import { HelpCircle, RefreshCw, Search } from 'lucide-react';
import { Input } from '../../../ui/index.ts';
import {
  GroupCard, SettingRow, SettingText, SettingsSelect, Toggle,
} from '../controls.tsx';
import { useStoredSetting } from '../storedSetting.ts';
import { agentModels } from '../../../bridge/ports/models.ts';
import type { AgentModel } from '../../../bridge/ports/models.ts';
import { isTauriAvailable } from '../../../panes/browserPreview.ts';
import './models.css';

type ModelsState =
  | { status: 'unavailable' }
  | { status: 'loading' }
  | { status: 'ready'; models: AgentModel[] }
  | { status: 'error'; error: string };

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Models settings (screenshot 00_14_18): picker visibility toggles
 * persist in localStorage; the model list itself comes from the host
 * `agent_models` command — never a fabricated fallback. Outside Tauri
 * (browser preview) an honest unavailable state shows instead of a
 * fictional list.
 */
export default function ModelsSection() {
  const [visible, setVisible] = useStoredSetting<Record<string, boolean>>('models.visible', {});
  const [query, setQuery] = useState('');
  const [exploreModel, setExploreModel] = useStoredSetting('models.exploreModel', 'Default');
  const [effort, setEffort] = useStoredSetting('models.effort', 'Low');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [state, setState] = useState<ModelsState>(
    () => (isTauriAvailable() ? { status: 'loading' } : { status: 'unavailable' }),
  );

  useEffect(() => {
    if (!isTauriAvailable()) {
      setState({ status: 'unavailable' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    agentModels()
      .then((models) => {
        if (!cancelled) setState({ status: 'ready', models: models ?? [] });
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ status: 'error', error: errText(e) });
      });
    return () => { cancelled = true; };
  }, [reloadNonce]);

  const models = state.status === 'ready' ? state.models : [];
  // Explore-subagent choices carry model IDs (the host resolves
  // them at turn time); labels are display-only.
  const exploreChoices = [
    { value: 'Default', label: 'Default' },
    { value: 'Disable', label: 'Disable' },
    { value: 'Inherit from parent', label: 'Inherit from parent' },
    ...models.map((m) => ({
      value: m.id,
      label: [m.label?.trim() ? m.label : m.id, m.facts?.trim() ?? '']
        .filter(Boolean).join(' '),
    })),
  ];
  const exploreLabel = exploreChoices.find((c) => c.value === exploreModel)?.label ?? 'Default';

  // Migrate values persisted by the old label-based dropdown.
  useEffect(() => {
    if (state.status !== 'ready' || exploreModel === 'Default') return;
    const known = exploreChoices.some((c) => c.value === exploreModel);
    if (!known) {
      const byLabel = models.find((m) => (m.label?.trim() ? m.label : m.id) === exploreModel);
      setExploreModel(byLabel ? byLabel.id : 'Default');
    }
    // exploreChoices/models change with the catalogue; run when they do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, models.length]);
  const needle = query.trim().toLowerCase();
  const shown = models.filter(
    (m) => !needle || `${m.label} ${m.id}`.toLowerCase().includes(needle),
  );

  return (
    <>
      <p className="cm-settings-subtitle">Choose which models appear in the model picker</p>

      <GroupCard label="Task Models">
        <SettingRow>
          <SettingText
            label="Explore Subagent Model"
            desc="Choose a model or use the cost- and availability-aware default"
            labelSuffix={(
              <HelpCircle size={13} aria-hidden="true" style={{ color: 'var(--cm-faint)', marginLeft: 5 }} />
            )}
          />
          <SettingsSelect
            label="Explore Subagent Model"
            options={exploreChoices.map((c) => c.label)}
            value={exploreLabel}
            onChange={(label) => {
              const choice = exploreChoices.find((c) => c.label === label);
              if (choice) setExploreModel(choice.value);
            }}
          />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Projects">
        <SettingRow>
          <SettingText
            label="Coordinator effort"
            desc="A new Project's coordinator starts at this effort. You can change it in the chat's model picker."
          />
          <SettingsSelect
            label="Coordinator effort"
            options={['Low', 'Medium', 'High']}
            value={effort}
            onChange={setEffort}
          />
        </SettingRow>
      </GroupCard>

      <div className="cm-set-card">
        <div className="cm-model-search-row">
          <span className="cm-model-search">
            <Search size={14} className="cm-model-search-icon" aria-hidden="true" />
            <Input
              value={query}
              aria-label="Add or search model"
              placeholder="Add or search model"
              onChange={(event) => setQuery(event.target.value)}
            />
          </span>
          <button
            type="button"
            className="cm-set-step-btn"
            aria-label="Refresh model list"
            disabled={state.status === 'loading' || state.status === 'unavailable'}
            title={state.status === 'unavailable'
              ? "Model list isn't available outside the desktop app"
              : 'Refresh model list'}
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            <RefreshCw size={14} aria-hidden="true" />
          </button>
        </div>
        {state.status === 'loading' ? (
          <p className="cm-set-empty-card">Loading models…</p>
        ) : state.status === 'unavailable' ? (
          <p className="cm-set-empty-card">Model list isn’t available outside the desktop app.</p>
        ) : state.status === 'error' ? (
          <p className="cm-set-empty-card" role="alert">Couldn’t load models: {state.error}</p>
        ) : models.length === 0 ? (
          <p className="cm-set-empty-card">No models returned by the backend.</p>
        ) : shown.length === 0 ? (
          <p className="cm-set-empty-card">No models match “{query}”.</p>
        ) : null}
        {shown.map((model) => {
          const name = model.label?.trim() ? model.label : model.id;
          return (
            <SettingRow key={model.id}>
              <span className="cm-set-label">
                {name}
                {model.unavailable ? ` — unavailable: ${model.unavailable}` : ''}
              </span>
              <Toggle
                label={name}
                checked={visible[model.id] ?? true}
                onChange={(checked) =>
                  setVisible((prev) => ({ ...prev, [model.id]: checked }))}
              />
            </SettingRow>
          );
        })}
      </div>
    </>
  );
}
