import { useState } from 'react';
import { X, Settings2, Search } from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import type { PluginsState } from './state';
import { usablePlugin } from './connectionStatus';
import PluginIcon from './PluginIcon';

export function SelectedPlugins({ state, busy }: { state: PluginsState; busy: boolean }) {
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
            onClick={() => state.select(state.selected.filter((id) => id !== p.id))}
          >
            <X size={13} />
          </button>
        </span>
      ))}
    </div>
  );
}

export default function PluginPicker({
  state,
  busy,
  onManage,
  onClose,
  canUse,
}: {
  state: PluginsState;
  busy: boolean;
  onManage: () => void;
  onClose: () => void;
  canUse: boolean;
}) {
  const [query, setQuery] = useState('');
  const enabled = state.installed.filter((plugin) => plugin.enabled);
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matches = enabled.filter((app) =>
    terms.every((term) =>
      `${app.manifest.name} ${app.manifest.description}`.toLocaleLowerCase().includes(term),
    ),
  );
  return (
    <Modal title="Choose apps" onClose={onClose}>
      {!canUse && <p className="plugin-help">Switch to a model with tool support to use apps.</p>}
      <label className="app-directory-search app-tool-search">
        <Search size={17} aria-hidden />
        <input
          autoFocus
          type="search"
          placeholder="Search your apps"
          aria-label="Search your apps"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="plugin-picker-list">
        {matches.map((p) => (
          <label key={p.id} className="plugin-picker-item">
            <input
              type="checkbox"
              checked={state.selected.includes(p.id)}
              disabled={
                busy ||
                !canUse ||
                !usablePlugin(p) ||
                (!state.selected.includes(p.id) && state.selected.length >= 8)
              }
              onChange={(e) =>
                state.select(
                  e.target.checked
                    ? [...state.selected, p.id]
                    : state.selected.filter((id) => id !== p.id),
                )
              }
            />
            <PluginIcon manifest={p.manifest} />
            <span>
              <strong>{p.manifest.name}</strong>
              <small>
                {usablePlugin(p)
                  ? p.manifest.description
                  : 'Connect this app and enable its tools in Apps first.'}
              </small>
            </span>
          </label>
        ))}
        {!!enabled.length && !matches.length && (
          <p className="plugin-help">No apps match your search.</p>
        )}
        {!enabled.length && (
          <p className="plugin-help" role={state.loading ? 'status' : undefined}>
            {state.loading
              ? 'Loading your apps…'
              : 'Browse apps or connect a service to use it here.'}
          </p>
        )}
        {state.error && (
          <p className="form-error" role="alert">
            {state.error}{' '}
            <button type="button" onClick={state.reload}>
              Retry
            </button>
          </p>
        )}
      </div>
      <label className="plugin-check">
        <input
          type="checkbox"
          checked={!state.paused}
          disabled={busy}
          onChange={(e) => state.pause(!e.target.checked)}
        />
        Use connected apps for this response
      </label>
      <p className="plugin-help">
        Choose up to eight explicitly. Enabled automatic workflows may also be selected when
        relevant. External actions keep their approval requirements.
      </p>
      <div className="plugin-dialog-actions">
        <button className="secondary-button" onClick={onManage}>
          <Settings2 size={15} />
          {enabled.length ? 'Manage apps' : 'Browse apps'}
        </button>
        <button className="primary-button" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}
