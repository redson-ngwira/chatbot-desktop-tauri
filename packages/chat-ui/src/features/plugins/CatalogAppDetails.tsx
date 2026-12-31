import type { ReactNode } from 'react';
import { ArrowLeft, Check, Settings2 } from 'lucide-react';
import { usablePlugin } from './connectionStatus';
import PluginConnection from './PluginConnection';
import CatalogAppSettings from './CatalogAppSettings';
import PluginIcon from './PluginIcon';
import type { Plugin, PluginManifest } from './types';
import './catalog-app.css';

export default function CatalogAppDetails({
  manifest,
  plugin,
  settings,
  ready,
  setupProblem,
  busy,
  browserPending,
  onBack,
  onSettings,
  onChanged,
  onBrowserConnect,
  onConnect,
  onUse,
  notice,
}: {
  manifest: PluginManifest;
  plugin?: Plugin;
  settings: boolean;
  ready: boolean;
  setupProblem?: string;
  busy: boolean;
  browserPending: boolean;
  onBack: () => void;
  onSettings: (value: boolean) => void;
  onChanged: () => void;
  onBrowserConnect?: (id: string) => Promise<void>;
  onConnect: () => void;
  onUse: (id: string) => void;
  notice: ReactNode;
}) {
  const managing = settings && !!plugin;
  const connected = plugin?.connection?.status === 'connected';
  const usable = !!plugin && usablePlugin(plugin);
  const connection = plugin && (
    <PluginConnection
      key={plugin.id}
      plugin={plugin}
      ready={ready}
      setupProblem={setupProblem}
      onChanged={onChanged}
      onBrowserConnect={onBrowserConnect}
      browserPending={browserPending}
      compact
    />
  );

  return (
    <article className="catalog-app">
      <button className="plugin-back" onClick={managing ? () => onSettings(false) : onBack}>
        <ArrowLeft size={15} aria-hidden />
        {managing ? manifest.name : 'All plugins'}
      </button>
      <header className="catalog-app-header">
        <PluginIcon manifest={manifest} />
        <div>
          <h1>{managing ? `${manifest.name} settings` : manifest.name}</h1>
          {manifest.publisher && <p>By {manifest.publisher}</p>}
        </div>
        {!managing && (
          <div className="catalog-app-actions">
            {plugin && (
              <button className="secondary-button" onClick={() => onSettings(true)}>
                <Settings2 size={15} aria-hidden />
                Settings
              </button>
            )}
            {connected ? (
              <button
                className="primary-button"
                disabled={busy || !usable}
                onClick={() => plugin && onUse(plugin.id)}
              >
                Use in chat
              </button>
            ) : !plugin ? (
              <button
                className="primary-button"
                disabled={busy || !ready || !!setupProblem}
                onClick={onConnect}
              >
                Connect account
              </button>
            ) : null}
          </div>
        )}
      </header>
      {notice}
      {managing && plugin ? (
        <CatalogAppSettings plugin={plugin} busy={busy} onChanged={onChanged} onRemoved={onBack}>
          {connection}
        </CatalogAppSettings>
      ) : (
        <>
          {manifest.description && (
            <p className="catalog-app-description">{manifest.description}</p>
          )}
          {!plugin && (!ready || setupProblem) && (
            <p className="plugin-help" role="status">
              {setupProblem || 'Account connections are temporarily unavailable.'}
            </p>
          )}
          {connected ? (
            <div className="catalog-app-connected">
              <Check size={16} aria-hidden />
              <span>Account connected</span>
              {!usable && (
                <button onClick={() => onSettings(true)}>
                  {!plugin?.enabled ? 'Enable in settings' : plugin.connection?.tools.length ? 'Review permissions' : 'Refresh tools in settings'}
                </button>
              )}
            </div>
          ) : (
            connection
          )}
        </>
      )}
      {(manifest.category || manifest.websiteUrl || manifest.privacyUrl) && (
        <details className="catalog-app-info">
          <summary>About this plugin</summary>
          <dl>
            {manifest.category && (
              <div>
                <dt>Category</dt>
                <dd>{manifest.category}</dd>
              </div>
            )}
            {manifest.websiteUrl && (
              <div>
                <dt>Website</dt>
                <dd>
                  <a href={manifest.websiteUrl} target="_blank" rel="noopener noreferrer">
                    Visit website
                  </a>
                </dd>
              </div>
            )}
            {manifest.privacyUrl && (
              <div>
                <dt>Privacy policy</dt>
                <dd>
                  <a href={manifest.privacyUrl} target="_blank" rel="noopener noreferrer">
                    View policy
                  </a>
                </dd>
              </div>
            )}
          </dl>
        </details>
      )}
    </article>
  );
}
