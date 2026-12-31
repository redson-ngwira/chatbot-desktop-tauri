import { useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { pluginAPI } from './api';
import PluginIcon from './PluginIcon';
import type { PluginsState } from './state';
import type { PluginManifest } from './types';
export default function PluginSettings({
  state,
  onOpen,
  onBrowse,
}: {
  state: PluginsState;
  onOpen: (m: PluginManifest) => void;
  onBrowse: () => void;
}) {
  const [query, setQuery] = useState(''),
    [working, setWorking] = useState(false),
    [error, setError] = useState('');
  const preference = state.preferences ?? { readPolicy: 'tool', revision: 0 };
  return (
    <>
      <header className="plugin-directory-heading plugin-settings-heading">
        <div>
          <h1>App settings</h1>
          <p>Manage connected accounts and execution permissions.</p>
        </div>
        <button className="secondary-button" onClick={onBrowse}>
          Browse directory
        </button>
      </header>
      <label className="plugin-directory-search">
        <Search size={17} />
        <input
          type="search"
          aria-label="Search connected plugins"
          placeholder="Search connected plugins"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <section className="plugin-default-policy">
        <label htmlFor="plugin-policy">Default permission</label>
        <select
          id="plugin-policy"
          value={preference.readPolicy}
          disabled={working || !state.creatorSupported}
          onChange={(e) => {
            setWorking(true);
            setError('');
            void pluginAPI
              .preferences(e.target.value as 'ask' | 'tool' | 'read', preference.revision)
              .then(state.reload)
              .catch((e) => setError(e.message))
              .finally(() => setWorking(false));
          }}
        >
          <option value="ask">Always ask</option>
          <option value="tool">Use per-tool permissions</option>
          <option value="read">Allow enabled read-only tools</option>
        </select>
      </section>
      <p className="plugin-help plugin-policy-help">
        Only tools you enabled are available. External writes always need approval. “Always ask”
        also overrides individual automatic-read permissions.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error} <button onClick={state.reload}>Refresh</button>
        </p>
      )}
      <div className="plugin-settings-list">
        {state.installed
          .filter((p) =>
            `${p.manifest.name} ${p.manifest.description}`
              .toLowerCase()
              .includes(query.toLowerCase()),
          )
          .map((p) => (
            <button key={p.id} onClick={() => onOpen(p.manifest)}>
              <PluginIcon manifest={p.manifest} />
              <span>
                <strong>{p.manifest.name}</strong>
                <small>
                  {p.manifest.connector
                    ? p.connection?.status || 'Not connected'
                    : p.enabled
                      ? 'Enabled workflow'
                      : 'Disabled workflow'}
                </small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
      </div>
    </>
  );
}
