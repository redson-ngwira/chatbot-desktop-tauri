// Composer chip dropdown menus (Devin pattern): mode menu with
// descriptions + checkmark + kbd hint; model menu with search,
// capability facts, current marker. Pure presentation — selection
// logic stays in ModeModelControls.

import { useMemo, useState } from 'react';
import { Check, ClipboardList, Code, MessageCircle, Search } from 'lucide-react';
import type { AgentMode } from '../bridge/shapes/run.ts';
import type { CodingModel } from '../bridge/shapes/catalog.ts';
import './menus.css';

const MODE_DESCRIPTIONS: Record<string, string> = {
  ask: "Reads but won't edit",
  plan: 'Plan changes before implementing',
  build: 'Can write and edit code',
};

function modeIcon(id: AgentMode) {
  if (id === 'ask') return <MessageCircle size={15} aria-hidden="true" />;
  if (id === 'plan') return <ClipboardList size={15} aria-hidden="true" />;
  return <Code size={15} aria-hidden="true" />;
}

export interface ModeMenuProps {
  options: readonly { id: AgentMode; label: string }[];
  value?: AgentMode;
  onSelect(id: AgentMode): void;
  onClose(): void;
}

export function ModeMenu(props: ModeMenuProps) {
  return (
    <div className="cm-conv-menu cm-conv-mode-menu" role="menu" aria-label="Mode">
      {props.options.map((option) => (
        <button key={option.id} type="button" role="menuitemradio"
          aria-checked={props.value === option.id}
          className="cm-conv-menu-row"
          onClick={() => { props.onSelect(option.id); props.onClose(); }}>
          <span className="cm-conv-menu-icon" aria-hidden="true">{modeIcon(option.id)}</span>
          <span className="cm-conv-menu-text">
            <span className="cm-conv-menu-label">{option.label}</span>
            <span className="cm-conv-menu-desc">{MODE_DESCRIPTIONS[option.id] ?? ''}</span>
          </span>
          {props.value === option.id ? <Check size={15} className="cm-conv-menu-check" aria-hidden="true" /> : null}
        </button>
      ))}
      <p className="cm-conv-menu-foot">
        Use <kbd>Ctrl</kbd><kbd>.</kbd> to switch modes
      </p>
    </div>
  );
}

export interface ModelMenuProps {
  models: readonly CodingModel[];
  selectedModelId?: string | null;
  effectiveModelId?: string | null;
  factsFor(model: CodingModel): string;
  onPick(model: CodingModel): void;
  onClose(): void;
}

export function ModelMenu(props: ModelMenuProps) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q === '') return props.models;
    return props.models.filter((m) =>
      (m.label ?? m.id).toLowerCase().includes(q) || m.id.toLowerCase().includes(q));
  }, [props.models, query]);
  return (
    <div className="cm-conv-menu cm-conv-model-menu" role="listbox" aria-label="Models">
      <span className="cm-conv-menu-search">
        <Search size={14} aria-hidden="true" />
        <input aria-label="Search models" placeholder="Search all models"
          value={query} onChange={(e) => setQuery(e.target.value)} />
      </span>
      {filtered.map((model) => {
        const unavailable = model.unavailableReason !== undefined;
        const isCurrent = model.id === props.selectedModelId ||
          (props.selectedModelId === undefined && model.id === props.effectiveModelId);
        return (
          <button key={model.id} type="button" role="option" aria-selected={isCurrent}
            aria-current={isCurrent || undefined} disabled={unavailable}
            className={`cm-conv-menu-row${isCurrent ? ' cm-conv-menu-row--sel' : ''}`}
            onClick={() => { props.onPick(model); }}>
            <span className="cm-conv-menu-text">
              <span className="cm-conv-menu-label">{model.label ?? model.id}</span>
              <span className="cm-conv-menu-desc">
                {unavailable ? `Unavailable: ${model.unavailableReason}` : props.factsFor(model)}
              </span>
            </span>
            {isCurrent ? <Check size={15} className="cm-conv-menu-check" aria-hidden="true" /> : null}
          </button>
        );
      })}
      {filtered.length === 0 ? (
        <p className="cm-conv-menu-empty">
          {props.models.length === 0
            ? 'No models in the catalogue yet — refresh the model list.'
            : 'No models match your search.'}
        </p>
      ) : null}
    </div>
  );
}
