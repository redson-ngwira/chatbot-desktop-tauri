import { useState, type ReactNode } from 'react';
import { pluginAPI } from './api';
import type { Plugin } from './types';

export default function CatalogAppSettings({
  plugin,
  busy,
  onChanged,
  onRemoved,
  children,
}: {
  plugin: Plugin;
  busy: boolean;
  onChanged: () => void;
  onRemoved: () => void;
  children: ReactNode;
}) {
  const [working, setWorking] = useState(false);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [error, setError] = useState('');
  const disabled = busy || working;

  async function save(action: () => Promise<unknown>) {
    if (disabled) return;
    setWorking(true);
    setError('');
    try {
      await action();
      onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not update this plugin.');
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="catalog-app-settings">
      {children}
      <details className="catalog-app-info">
        <summary>Chat availability</summary>
        <label className="catalog-app-setting">
          <span>Enable in chat</span>
          <input
            type="checkbox"
            checked={plugin.enabled}
            disabled={disabled}
            onChange={(event) => {
              const enabled = event.target.checked;
              void save(() => pluginAPI.update(plugin, enabled, plugin.automatic));
            }}
          />
        </label>
        <label className="catalog-app-setting">
          <span>Make available automatically</span>
          <input
            type="checkbox"
            checked={plugin.automatic}
            disabled={disabled || !plugin.enabled}
            onChange={(event) => {
              const automatic = event.target.checked;
              void save(() => pluginAPI.update(plugin, plugin.enabled, automatic));
            }}
          />
        </label>
      </details>
      {confirmRemoval ? (
        <div className="catalog-app-confirm">
          <p>Remove {plugin.manifest.name} and its saved connection?</p>
          <button
            className="secondary-button"
            disabled={working}
            onClick={() => setConfirmRemoval(false)}
          >
            Cancel
          </button>
          <button
            className="danger-button"
            disabled={disabled}
            onClick={() =>
              void save(async () => {
                await pluginAPI.remove(plugin);
                onRemoved();
              })
            }
          >
            {working ? 'Removing…' : 'Remove plugin'}
          </button>
        </div>
      ) : (
        <button
          className="catalog-app-remove"
          disabled={disabled}
          onClick={() => setConfirmRemoval(true)}
        >
          Remove plugin
        </button>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
