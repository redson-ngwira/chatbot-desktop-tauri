import { hasServerFeature } from '../../shared/lib/client';
import { X } from 'lucide-react';
import type { SkillsState } from './state';
import './skills.css';
export default function SkillSelection({
  state,
  disabled,
  onOpen,
  automaticSupported = true,
}: {
  state: SkillsState;
  disabled: boolean;
  onOpen: () => void;
  automaticSupported?: boolean;
}) {
  const automatic =
    hasServerFeature('skill-runtime') && state.items.some((v) => v.enabled && v.automatic);
  if (!state.selected.length && !automatic) return null;
  return (
    <div className="selected-skills" aria-label="Selected skills">
      {automatic && (
        <button
          type="button"
          className="skill-auto-toggle"
          disabled={disabled || !automaticSupported}
          title={
            !automaticSupported ? 'Choose a model with tools to use automatic skills.' : undefined
          }
          aria-pressed={!state.automaticPaused}
          onClick={() => state.setAutomaticPaused(!state.automaticPaused)}
        >
          {!automaticSupported
            ? 'Automatic skills unavailable for this model'
            : state.automaticPaused
              ? 'Automatic skills paused'
              : 'Automatic skills on'}
        </button>
      )}
      {state.selected.map((v) => (
        <span key={v.id}>
          <button type="button" onClick={onOpen} disabled={disabled} title={`Skill: ${v.name}`}>
            /{v.slug}
          </button>
          <button
            type="button"
            aria-label={`Remove ${v.name}`}
            disabled={disabled}
            onClick={() => state.select(state.selected.filter((s) => s.id !== v.id))}
          >
            <X size={13} />
          </button>
        </span>
      ))}
    </div>
  );
}
