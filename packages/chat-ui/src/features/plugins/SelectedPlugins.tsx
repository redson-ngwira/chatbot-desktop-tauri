import { X } from 'lucide-react';
import type { PluginsState } from './state';
import PluginIcon from './PluginIcon';

export default function SelectedPlugins({
  state,
  busy,
  onRemove,
}: {
  state: PluginsState;
  busy: boolean;
  onRemove: (slug: string) => void;
}) {
  const selected = state.paused ? [] : state.installed.filter((p) => state.selected.includes(p.id));
  if (!selected.length) return null;
  return (
    <div className="plugin-composer-controls" role="group" aria-label="Apps for this message">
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
