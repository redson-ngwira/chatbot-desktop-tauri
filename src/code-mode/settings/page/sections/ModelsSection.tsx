import { useState } from 'react';
import { HelpCircle, RefreshCw, Search } from 'lucide-react';
import { Input } from '../../../ui/index.ts';
import {
  GroupCard, SettingRow, SettingText, SettingsSelect, Toggle,
} from '../controls.tsx';
import './models.css';

const MODELS = [
  'Grok 4.7',
  'Grok 4.6',
  'Composer 2.5',
  'Claude Opus 5.5',
  'Claude Opus 5',
  'Claude Opus 4.8',
  'Gemini 4 Neon',
  'GPT-6.2 Sol',
  'GPT-6.1 Sol',
  'GPT-6 Sol',
  'Gemini 4 Carbon',
  'GPT-5.6 Sol',
  'GPT-5.5',
  'Claude Fable 5.2',
];

/** Models settings (screenshot 00_14_18): picker visibility toggles. */
export default function ModelsSection() {
  const [visible, setVisible] = useState<Record<string, boolean>>(
    () => Object.fromEntries(MODELS.map((m) => [m, true])),
  );
  const [query, setQuery] = useState('');
  const [exploreModel, setExploreModel] = useState('Default');
  const [effort, setEffort] = useState('Low');

  const shown = MODELS.filter(
    (m) => m.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <>
      <p className="cm-settings-subtitle">Choose which models appear in the model picker</p>

      <GroupCard label="Task Models">
        <SettingRow>
          <SettingText
            label="Explore Subagent Model"
            desc="Choose a model or use the cost- and availability-aware default"
          />
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <HelpCircle size={14} aria-hidden="true" style={{ color: 'var(--cm-faint)' }} />
            <SettingsSelect
              label="Explore Subagent Model"
              options={['Default', ...MODELS.slice(0, 4)]}
              value={exploreModel}
              onChange={setExploreModel}
            />
          </span>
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
            aria-label="Refresh model list (not available in this preview)"
            aria-disabled="true"
            title="Model list refresh isn't available in this preview"
            onClick={(event) => event.preventDefault()}
          >
            <RefreshCw size={14} aria-hidden="true" />
          </button>
        </div>
        {shown.map((model) => (
          <SettingRow key={model} >
            <span className="cm-set-label">{model}</span>
            <Toggle
              label={model}
              checked={Boolean(visible[model])}
              onChange={(checked) =>
                setVisible((prev) => ({ ...prev, [model]: checked }))}
            />
          </SettingRow>
        ))}
        {shown.length === 0 ? (
          <p className="cm-set-empty-card">No models match “{query}”.</p>
        ) : null}
      </div>
    </>
  );
}
