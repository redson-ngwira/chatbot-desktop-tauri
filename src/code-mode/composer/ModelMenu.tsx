import { useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { filterModels, type ModelOption } from './composerLogic.ts';
import { browserSettingStorage, readSetting } from '../settings/page/storedSetting.ts';

// Demo fixtures mirroring the model picker in screenshot 22_54_54.
// Replaced by the real model catalog through Composer's `models` prop.
export const DEMO_MODELS: ModelOption[] = [
  { id: 'gpt-5-5', name: 'GPT-5.5', fact: 'Medium' },
  { id: 'claude-fable-5-2', name: 'Claude Fable 5.2', fact: 'High' },
  { id: 'gpt-6-2-astra', name: 'GPT-6.2 Astra', fact: 'High' },
  { id: 'claude-fable-5', name: 'Claude Fable 5', fact: 'High' },
  { id: 'grok-4-5', name: 'Grok 4.5', fact: 'High Fast' },
  { id: 'gpt-5-6-terra', name: 'GPT-5.6 Terra', fact: 'Medium' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', fact: 'High' },
  { id: 'muse-wonder', name: 'Muse Wonder', fact: 'High' },
  { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', fact: 'High' },
  { id: 'auto/best-free', name: 'auto/best-free' },
];

export default function ModelMenu({
  models,
  selectedId,
  open,
  onOpenChange,
  onModelChange,
}: {
  models: ModelOption[];
  selectedId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onModelChange: (model: ModelOption) => void;
}) {
  const [query, setQuery] = useState('');
  const visibleMap = readSetting<Record<string, boolean>>(browserSettingStorage(), 'models.visible', {});
  const pickerModels = models.filter((model) => visibleMap[model.id] ?? true);
  const filtered = filterModels(pickerModels.length > 0 ? pickerModels : models, query);
  const selected = models.find((m) => m.id === selectedId) ?? models[0];
  // Honest empty state (desktop app with no catalog yet): never
  // dress an empty list up as the "Auto" picker entry.
  if (models.length === 0) {
    return (
      <div className="cm-composer-wrap">
        <button type="button" className="cm-chip-btn" disabled
          aria-label="Model: no models available" title="No models available">
          <span>No models</span>
        </button>
      </div>
    );
  }
  const chipIsAuto = !selected || selected.id === 'auto/best-free';
  const chipName = chipIsAuto ? 'Auto' : selected.name;

  return (
    <div className="cm-composer-wrap cm-model-control">
      <button
        type="button"
        className="cm-chip-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Model: ${chipName}. Switch model`}
        title={selected?.fact ?? chipName}
        onClick={() => onOpenChange(!open)}
      >
        {chipIsAuto ? <span className="cm-chip-dot" aria-hidden="true" /> : null}
        <span className="cm-model-control-label">{chipName}</span>
        <ChevronDown size={13} aria-hidden />
      </button>
      {open ? (
        <div className="cm-menu" data-align="right" role="menu" aria-label="Model">
          <label className="cm-menu-search">
            <Search size={14} aria-hidden />
            <input
              autoFocus
              value={query}
              placeholder="Search models"
              aria-label="Search models"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {filtered.map((model) => {
            const isSelected = model.id === selectedId;
            return (
              <button
                key={model.id}
                type="button"
                className="cm-menu-row"
                role="menuitemradio"
                aria-checked={isSelected}
                disabled={model.unavailable ? true : undefined}
                onClick={() => {
                  onModelChange(model);
                  onOpenChange(false);
                }}
              >
                <span>{model.name}</span>
                {model.fact ? <span className="cm-menu-fact">{model.fact}</span> : null}
                {isSelected ? (
                  <Check size={14} aria-hidden />
                ) : null}
              </button>
            );
          })}
          {filtered.length === 0 ? (
            <div className="cm-menu-group-label">No models match “{query}”</div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
