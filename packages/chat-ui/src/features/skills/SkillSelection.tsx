import { X } from 'lucide-react';
import type { SkillsState } from './state';
import './skills.css';
export default function SkillSelection({
  state,
  disabled,
}: {
  state: SkillsState;
  disabled: boolean;
}) {
  if (!state.selected.length) return null;
  return (
    <div className="selected-skills" aria-label="Selected skills">
      {state.selected.map((v) => (
        <span key={v.id}>
          <span className="selected-skill-name" title={v.name}>
            /{v.slug}
          </span>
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
