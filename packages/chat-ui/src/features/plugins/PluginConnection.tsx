import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, Unplug, Search } from 'lucide-react';
import { pluginAPI } from './api';
import ComposioCredentialForm from './ComposioCredentialForm';
import type { Plugin } from './types';
export default function PluginConnection({
  plugin,
  ready,
  setupProblem,
  onChanged,
  onBrowserConnect,
  browserPending,
  compact = false,
}: {
  plugin: Plugin;
  ready: boolean;
  setupProblem?: string;
  onChanged: () => void;
  onBrowserConnect?: (id: string) => Promise<void>;
  browserPending?: boolean;
  compact?: boolean;
}) {
  const [token, setToken] = useState(''),
    [query, setQuery] = useState(''),
    [working, setWorking] = useState(false),
    [error, setError] = useState(''),
    [confirm, setConfirm] = useState(false);
  const [tools, setTools] = useState(plugin.connection?.tools || []);
  useEffect(() => setTools(plugin.connection?.tools || []), [plugin.connection?.revision]);
  const connector = plugin.manifest.connector;
  if (!connector) return null;
  const connectionReady = ready || connector.auth === 'none';
  const providerCredentials = !!connector.toolkit && connector.auth === 'bearer';
  const connected = plugin.connection?.status === 'connected';
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const visibleTools = tools.filter((tool) =>
    terms.every((term) => `${tool.name} ${tool.description}`.toLocaleLowerCase().includes(term)),
  );
  const run = async (action: () => Promise<unknown>) => {
    if (working) return;
    setWorking(true);
    setError('');
    try {
      await action();
      setToken('');
      setConfirm(false);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  };
  async function signIn() {
    if (onBrowserConnect) return onBrowserConnect(plugin.id);
    const result = await pluginAPI.oauth(plugin.id);
    location.assign(result.authorizationUrl);
  }
  return (
    <section className="plugin-connection">
      <header>
        <div>
          <h2>Connection</h2>
          <p>
            {connected
              ? 'Connected'
              : plugin.connection?.status === 'expired'
                ? 'Reconnect account'
                : 'Not connected'}{' '}
            · {connector.toolkit ? 'Composio' : new URL(connector.endpoint).hostname}
          </p>
        </div>
      </header>
      {!compact && (
        <p className="plugin-help">
          {connector.toolkit
            ? 'Every Composio tool call requires your approval.'
            : 'Actions that change anything on this service require approval.'}
        </p>
      )}
      {plugin.connection?.error && (
        <p className="plugin-help" role="status">
          {plugin.connection.error}
        </p>
      )}
      {connected && !tools.length && (
        <div className="plugin-connection-actions">
          <p role="status">Account connected. Tools could not be loaded yet.</p>
          <button type="button" className="secondary-button" disabled={working}
            onClick={() => void run(() => pluginAPI.refresh(plugin.id))}>Refresh tools</button>
        </div>
      )}
      {!connected && browserPending && connector.auth === 'oauth' && (
        <div className="plugin-connection-actions">
          <p role="status">Finish connecting in your browser using the same Redchats account.</p>
          <button type="button" className="secondary-button" onClick={onChanged}>
            Check connection
          </button>
        </div>
      )}
      {(!connectionReady || setupProblem) && (
        <p className="form-error" role="status">
          {setupProblem ||
            'The administrator needs to configure encrypted connections before you can connect an account.'}
        </p>
      )}
      {connected && connector.auth === 'oauth' && !connector.toolkit && (
        <button
          type="button"
          className="secondary-button"
          disabled={working || !connectionReady || !!setupProblem}
          onClick={() => void run(signIn)}
        >
          {working ? 'Connecting…' : 'Reconnect account'} <ExternalLink size={14} aria-hidden />
        </button>
      )}
      {!connected ? (
        providerCredentials ? (
          connectionReady &&
          !setupProblem && (
            <ComposioCredentialForm
              key={plugin.id}
              pluginId={plugin.id}
              working={working}
              connect={(values) => void run(() => pluginAPI.connectCredentials(plugin.id, values))}
            />
          )
        ) : (
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                if (connector.auth === 'oauth') await signIn();
                else await pluginAPI.connect(plugin.id, token);
              });
            }}
          >
            {connector.auth === 'bearer' && (
              <label>
                Service access token
                <input
                  type="password"
                  autoComplete="off"
                  value={token}
                  disabled={working}
                  onChange={(e) => setToken(e.target.value)}
                  required
                />
                <small>
                  Encrypted on the server. Your token is never included in model prompts.
                </small>
              </label>
            )}
            <button
              className="primary-button"
              disabled={working || !connectionReady || !!setupProblem}
            >
              {working ? (
                'Connecting…'
              ) : connector.auth === 'oauth' ? (
                <>
                  {onBrowserConnect ? 'Open in browser' : 'Connect account'}
                  <ExternalLink size={14} />
                </>
              ) : (
                'Connect service'
              )}
            </button>
          </form>
        )
      ) : (
        <details className="plugin-tool-settings" open={compact ? undefined : true}>
          <summary>Tool permissions</summary>
          <p className="plugin-help">
            {connector.toolkit
              ? 'Every Composio tool call requires your approval.'
              : 'Actions that change anything on this service require approval.'}
          </p>
          <div className="integration-permission-heading">
            <h3>Choose tools</h3>
            <p>
              {tools.filter((tool) => tool.enabled).length} of {tools.length} enabled. You can
              change these permissions at any time.
            </p>
            <div>
              <button
                type="button"
                className="secondary-button small"
                disabled={working}
                onClick={() =>
                  setTools((items) =>
                    items.map((tool) => ({ ...tool, enabled: tool.readOnly, autoRead: false })),
                  )
                }
              >
                Select read tools
              </button>
              <button
                type="button"
                className="secondary-button small"
                disabled={working}
                onClick={() =>
                  setTools((items) =>
                    items.map((tool) => ({ ...tool, enabled: false, autoRead: false })),
                  )
                }
              >
                Deselect all
              </button>
            </div>
          </div>
          {tools.length > 8 && (
            <label className="app-directory-search app-tool-search">
              <Search size={17} aria-hidden />
              <input
                type="search"
                value={query}
                placeholder="Search plugin tools"
                aria-label="Search plugin tools"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          )}
          <div className="plugin-permissions">
            {tools.length ? (
              visibleTools.map((tool) => (
                <article key={tool.name}>
                  <label className="plugin-check">
                    <input
                      type="checkbox"
                      checked={tool.enabled}
                      disabled={working}
                      onChange={(e) =>
                        setTools((p) =>
                          p.map((t) =>
                            tool.name === t.name
                              ? {
                                  ...t,
                                  enabled: e.target.checked,
                                  autoRead: e.target.checked && t.autoRead,
                                }
                              : t,
                          ),
                        )
                      }
                    />
                    <strong>{tool.name.replace(/_/g, ' ')}</strong>
                    <span className="plugin-badge">{tool.readOnly ? 'Read' : 'Action'}</span>
                  </label>
                  <p>{tool.description}</p>
                  {tool.readOnly && (
                    <label className="plugin-check plugin-auto-read">
                      <input
                        type="checkbox"
                        checked={tool.autoRead}
                        disabled={working || !tool.enabled}
                        onChange={(e) =>
                          setTools((p) =>
                            p.map((t) =>
                              t.name === tool.name ? { ...t, autoRead: e.target.checked } : t,
                            ),
                          )
                        }
                      />
                      Allow this read tool without asking each time
                    </label>
                  )}
                </article>
              ))
            ) : (
              <p>No tools were returned by this service.</p>
            )}
            {!!tools.length && !visibleTools.length && <p>No tools match your search.</p>}
          </div>
          <div className="plugin-connection-actions">
            <button
              className="primary-button"
              disabled={
                working || JSON.stringify(tools) === JSON.stringify(plugin.connection?.tools)
              }
              onClick={() => void run(() => pluginAPI.tools(plugin, tools))}
            >
              {working ? 'Saving…' : 'Save permissions'}
            </button>
            <button
              className="secondary-button"
              disabled={working}
              onClick={() => void run(() => pluginAPI.refresh(plugin.id))}
            >
              <RefreshCw size={15} aria-hidden />
              Refresh tools
            </button>
            <button
              className="secondary-button"
              disabled={working}
              onClick={() => setConfirm(!confirm)}
            >
              <Unplug size={15} />
              Disconnect
            </button>
          </div>
          {confirm && (
            <div className="plugin-disconnect-confirm">
              <p>
                Disconnect this service? Saved credentials and tool grants will be removed, and
                pending actions will be cancelled. An operation already running may still finish at
                the provider.
              </p>
              <button
                className="danger-button"
                disabled={working}
                onClick={() => void run(() => pluginAPI.disconnect(plugin))}
              >
                Disconnect service
              </button>
              <button
                className="secondary-button"
                disabled={working}
                onClick={() => setConfirm(false)}
              >
                Keep connection
              </button>
            </div>
          )}
        </details>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
