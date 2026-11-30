import { Check, ArrowUpRight } from 'lucide-react';
import PluginIcon from './PluginIcon';
import { connectionStatus } from './connectionStatus';
import type { PluginsState } from './state';
import type { PluginManifest } from './types';

export default function PluginDirectoryRows({
  title,
  entries,
  state,
  onOpen,
  onConnect,
  busy,
}: {
  title: string;
  entries: PluginManifest[];
  state: PluginsState;
  onOpen: (manifest: PluginManifest) => void;
  onConnect: (manifest: PluginManifest) => void;
  busy: boolean;
}) {
  return (
    <section className="app-directory-section" aria-label={title}>
      <h2>{title}</h2>
      <div className="app-directory-rows">
        {entries.map((manifest) => {
          const installed = state.installed.find((p) => p.manifest.slug === manifest.slug);
          const problem =
            manifest.connector &&
            (!state.credentialsReady && manifest.connector.auth !== 'none'
              ? 'Encrypted connections need administrator setup.'
              : state.connectionSetup?.[manifest.connector.endpoint]);
          const status = connectionStatus(manifest, installed, problem || undefined);
          return (
            <div className="app-directory-row" key={manifest.slug}>
              <button
                type="button"
                className="app-directory-entry"
                onClick={() => onOpen(manifest)}
              >
                <PluginIcon manifest={manifest} />
                <span className="app-directory-copy">
                  <strong>{manifest.name}</strong>
                  <span>{manifest.description}</span>
                  {(installed || problem) && (
                    <small className={`app-directory-state is-${status.tone}`}>
                      {status.label}
                    </small>
                  )}
                </span>
              </button>
              {installed?.connection?.status === 'connected' ? (
                <Check className="app-directory-installed-icon" size={17} aria-label="Connected" />
              ) : manifest.connector?.toolkit ? (
                <button
                  type="button"
                  className="app-directory-add"
                  disabled={busy}
                  aria-label={`Connect ${manifest.name}`}
                  title={`Connect ${manifest.name}`}
                  onClick={() => onConnect(manifest)}
                >
                  <span>Connect</span>
                  <ArrowUpRight size={14} aria-hidden />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
