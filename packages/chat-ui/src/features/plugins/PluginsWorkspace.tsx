import { useEffect, useState } from 'react';
import { ArrowLeft, PanelLeftOpen, Settings2 } from 'lucide-react';
import { pluginAPI } from './api';
import { isNativeClient, openClientAppConnection } from '../../shared/lib/client';
import PluginDetails from './PluginDetails';
import CatalogAppDetails from './CatalogAppDetails';
import PluginDirectory from './PluginDirectory';
import PluginSettings from './PluginSettings';
import PluginOAuthNotice, { readPluginOAuthResult } from './PluginOAuthNotice';
import SkillsWorkspace from '../skills/SkillsWorkspace';
import type { SkillsState, SkillSummary } from '../skills/state';
import type { PluginsState } from './state';
import type { Plugin, PluginManifest } from './types';
import './plugins.css';

export default function PluginsWorkspace({
  state,
  busy,
  onSidebar,
  onClose,
  onSkills,
  onUse,
  skills,
  skillsBusy = false,
  userId = '',
  onSkillUse,
  onCreateWithChat,
}: {
  state: PluginsState;
  busy: boolean;
  onSidebar: () => void;
  onClose: () => void;
  onSkills: () => void;
  onUse: (id: string, command?: string) => void;
  skills?: SkillsState;
  skillsBusy?: boolean;
  userId?: string;
  onSkillUse?: (skill: SkillSummary) => void;
  onCreateWithChat?: () => void;
}) {
  const [view, setView] = useState<'discover' | 'installed' | 'settings' | 'skills'>(() =>
    new URLSearchParams(location.search).get('tab') === 'skills' ? 'skills' : 'discover',
  );
  const [detail, setDetail] = useState<PluginManifest | null>(null);
  const [appSettings, setAppSettings] = useState(false);
  const [pending, setPending] = useState<Plugin | null>(null);
  const [browserConnection, setBrowserConnection] = useState('');
  const [connecting, setConnecting] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [callback, setCallback] = useState(readPluginOAuthResult);
  const [requestedApp, setRequestedApp] = useState(() =>
    new URLSearchParams(location.search).get('app'),
  );
  const installed = detail
    ? (state.installed.find((p) => p.manifest.slug === detail.slug) ??
      (pending?.manifest.slug === detail.slug ? pending : undefined))
    : undefined;
  const callbackManifest = state.installed.find(
    (plugin) => plugin.id === (callback?.pluginId || requestedApp),
  )?.manifest;

  function clearCallback() {
    if (!callback && !requestedApp) return;
    const url = new URL(location.href);
    url.searchParams.delete('connection');
    url.searchParams.delete('plugin');
    url.searchParams.delete('app');
    history.replaceState(history.state, '', url);
    setCallback(null);
    setRequestedApp(null);
  }

  useEffect(() => {
    if (!callbackManifest) return;
    setView('installed');
    setDetail(callbackManifest);
  }, [callbackManifest]);

  const connectionNotice = callback && (
    <PluginOAuthNotice result={callback} onDismiss={clearCallback} />
  );

  useEffect(() => {
    if (!browserConnection) return;
    const controller = new AbortController();
    let inFlight = false;
    const check = async () => {
      if (inFlight || controller.signal.aborted || document.visibilityState !== 'visible') return;
      inFlight = true;
      try {
        const app = await pluginAPI.connection(browserConnection, controller.signal);
        if (app.connection?.status === 'connected' && !controller.signal.aborted) {
          setBrowserConnection('');
          setPending(app);
          state.reload();
        }
      } catch {
        // A closed browser or a temporary connection error leaves the pending app open.
      } finally {
        inFlight = false;
      }
    };
    const timer = window.setInterval(() => void check(), 3000);
    const expiry = window.setTimeout(() => {
      setBrowserConnection('');
      setError('Connection timed out. Sign in to the same Redchats account in the browser, then try again.');
    }, 10 * 60 * 1000);
    window.addEventListener('focus', check);
    void check();
    return () => {
      controller.abort();
      clearInterval(timer);
      clearTimeout(expiry);
      window.removeEventListener('focus', check);
    };
  }, [browserConnection, state.reload]);

  useEffect(() => {
    if (
      browserConnection &&
      state.installed.some(
        (app) => app.id === browserConnection && app.connection?.status === 'connected',
      )
    )
      setBrowserConnection('');
  }, [browserConnection, state.installed]);

  async function startBrowserConnection(id: string) {
    await openClientAppConnection(state.websiteOrigin, id);
    setBrowserConnection(id);
  }

  function open(manifest: PluginManifest) {
    clearCallback();
    setError('');
    setDetail(manifest);
    setAppSettings(false);
  }

  function navigate(next: typeof view) {
    setView(next);
    setDetail(null);
    setAppSettings(false);
    setPending(null);
    setError('');
    setQuery('');
    clearCallback();
  }

  async function connect(manifest: PluginManifest) {
    if (busy || connecting || !manifest.connector?.toolkit) return;
    const setupProblem = state.connectionSetup?.[manifest.connector.endpoint];
    if (!state.credentialsReady || setupProblem) {
      open(manifest);
      setError(setupProblem || 'Account connections are temporarily unavailable.');
      return;
    }
    const existing = state.installed.find((p) => p.manifest.slug === manifest.slug);
    if (existing?.connection?.status === 'connected') {
      open(manifest);
      return;
    }
    setConnecting(manifest.slug);
    setError('');
    try {
      const plugin = existing ?? (await pluginAPI.install(manifest.slug));
      setPending(plugin);
      state.reload();
      if (manifest.connector.auth !== 'oauth' || isNativeClient()) open(manifest);
      if (manifest.connector.auth === 'oauth') {
        if (isNativeClient()) await startBrowserConnection(plugin.id);
        else {
          const { authorizationUrl } = await pluginAPI.oauth(plugin.id);
          location.assign(authorizationUrl);
        }
      }
    } catch (failure) {
      open(manifest);
      setError(failure instanceof Error ? failure.message : 'Could not connect this plugin.');
    } finally {
      setConnecting('');
    }
  }

  function viewDirectory(next: 'discover' | 'installed') {
    navigate(next);
  }

  function goBack() {
    setDetail(null);
    setAppSettings(false);
    setPending(null);
    setError('');
    clearCallback();
  }

  return (
    <main className="plugins-screen-host">
      <header className="plugins-global-header">
        <div>
          <button
            className="icon-button sidebar-open-button"
            aria-label="Open sidebar"
            onClick={onSidebar}
          >
            <PanelLeftOpen size={19} />
          </button>
          <nav aria-label="Customization">
            <button
              aria-current={view === 'discover' || view === 'installed' ? 'page' : undefined}
              onClick={() => navigate('discover')}
            >
              Plugins
            </button>
            <button
              aria-current={view === 'skills' ? 'page' : undefined}
              onClick={() => (skills ? navigate('skills') : onSkills())}
            >
              Skills
            </button>
          </nav>
        </div>
        <button
          className="icon-button"
          aria-label="App settings"
          title="App settings"
          onClick={() => navigate('settings')}
        >
          <Settings2 size={17} />
        </button>
      </header>
      <div className="plugins-scroll">
        <div className="plugin-directory-content">
          {requestedApp && state.websiteOrigin && !state.loading && !callbackManifest && (
            <p className="form-error" role="alert">
              This app isn’t installed for this account. Sign in with the same Redchats account you use on desktop.
            </p>
          )}
          {!state.supported ? (
            <section className="plugins-empty">
              <h1>Plugins</h1>
              <p>Plugins are unavailable.</p>
            </section>
          ) : detail?.connector?.toolkit ? (
            <CatalogAppDetails
              key={detail.slug}
              manifest={installed?.manifest ?? detail}
              plugin={installed}
              settings={appSettings}
              ready={state.credentialsReady}
              setupProblem={state.connectionSetup?.[detail.connector.endpoint]}
              busy={busy || !!connecting}
              browserPending={installed?.id === browserConnection}
              onBack={goBack}
              onSettings={setAppSettings}
              onChanged={state.reload}
              onBrowserConnect={isNativeClient() ? startBrowserConnection : undefined}
              onConnect={() => void connect(detail)}
              onUse={onUse}
              notice={installed?.id === callback?.pluginId ? connectionNotice : null}
            />
          ) : detail ? (
            <PluginDetails
              key={detail.slug}
              detail={installed?.manifest ?? detail}
              catalogEntry={!!installed?.published || !!detail.connector?.toolkit}
              installed={installed}
              ready={state.credentialsReady}
              setupProblem={
                detail.connector ? state.connectionSetup?.[detail.connector.endpoint] : undefined
              }
              busy={busy || !!connecting}
              onChanged={state.reload}
              onBrowserConnect={isNativeClient() ? startBrowserConnection : undefined}
              browserPending={!!installed && installed.id === browserConnection}
              onConnect={() => void connect(detail)}
              onBack={goBack}
              onUse={onUse}
              connectionNotice={installed?.id === callback?.pluginId ? connectionNotice : null}
            />
          ) : view === 'settings' ? (
            <PluginSettings
              state={state}
              onOpen={(manifest) => {
                open(manifest);
                setAppSettings(!!manifest.connector?.toolkit);
              }}
              onBrowse={() => navigate('discover')}
            />
          ) : view === 'skills' && skills ? (
            <SkillsWorkspace
              state={skills}
              userId={userId}
              busy={skillsBusy}
              picking={false}
              onClose={() => navigate('discover')}
              onUse={(skill) => onSkillUse?.(skill)}
              onCreateWithChat={() => {
                onCreateWithChat?.();
                navigate('discover');
              }}
              inline
            />
          ) : (
            <PluginDirectory
              state={state}
              view={view === 'installed' ? 'installed' : 'discover'}
              onOpen={open}
              onView={viewDirectory}
              query={query}
              onQuery={setQuery}
              onConnect={(manifest) => void connect(manifest)}
              busy={busy || !!connecting}
            />
          )}
          {callback &&
            !callbackManifest &&
            (!callback.pluginId || !state.loading) &&
            connectionNotice}
          {(error || state.error) && (
            <p className="form-error" role="alert">
              {error || state.error}{' '}
              {state.error && <button onClick={state.reload}>Refresh</button>}
            </p>
          )}
          {connecting && (
            <p className="plugin-help" role="status">
              Connecting…
            </p>
          )}
          <button className="plugin-back-chat plugin-page-back" onClick={onClose}>
            <ArrowLeft size={14} />
            Back to chat
          </button>
        </div>
      </div>
    </main>
  );
}
