import { X } from 'lucide-react';
import type { PluginsState } from './state';
import PluginIcon from './PluginIcon';

export default function SelectedPlugins({
  state,
  busy,
  onRemove,
  onRemoveAutomatic,
}: {
  state: PluginsState;
  busy: boolean;
  onRemoveAutomatic?: () => void;
  onRemove: (slug: string) => void;
}) {
  const selected = state.paused ? [] : state.installed.filter((p) => state.selected.includes(p.id));
  if (!selected.length && !onRemoveAutomatic) return null;
  return (
    <div className="plugin-composer-controls" role="group" aria-label="Plugins for this message">
      {onRemoveAutomatic && (
        <span className="plugin-selected-chip">
          Automatic plugins
          <button
            type="button"
            aria-label="Turn off automatic plugins for this task"
            disabled={busy}
            onClick={onRemoveAutomatic}
          >
            <X size={13} />
          </button>
        </span>
      )}
      {selected.map((p) => (
        <span className="plugin-selected-chip" key={p.id}>
          <PluginIcon manifest={p.manifest} />
          {p.manifest.name}
          <button
            type="button"
            aria-label={`Remove ${p.manifest.name}`}
            disabled={busy}
            onClick={() => {
              state.select(state.selected.filter((id) => id !== p.id));
              onRemove(p.manifest.slug);
            }}
          >
            <X size={13} />
          </button>
        </span>
      ))}
    </div>
  );
}
