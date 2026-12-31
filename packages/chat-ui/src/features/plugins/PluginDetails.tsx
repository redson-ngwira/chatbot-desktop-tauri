import { useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowUpRight, BookOpen, Download, Trash2 } from 'lucide-react';
import DownloadLink from '../../shared/ui/DownloadLink';
import Modal from '../../shared/ui/Modal';
import { pluginAPI } from './api';
import PluginConnection from './PluginConnection';
import PluginIcon from './PluginIcon';
import { connectionStatus, usablePlugin } from './connectionStatus';
import PluginEditor from './PluginEditor';
import type { Plugin, PluginManifest } from './types';
export default function PluginDetails({
  detail,
  catalogEntry,
  installed,
  ready,
  setupProblem,
  busy,
  onChanged,
  onBrowserConnect,
  browserPending,
  onConnect,
  onBack,
  onUse,
  connectionNotice,
}: {
  detail: PluginManifest;
  catalogEntry: boolean;
  installed?: Plugin;
  ready: boolean;
  setupProblem?: string;
  busy: boolean;
  onChanged: () => void;
  onBrowserConnect?: (id: string) => Promise<void>;
  browserPending?: boolean;
  onConnect: () => void;
  onBack: () => void;
  onUse: (id: string, command?: string) => void;
  connectionNotice?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [working, setWorking] = useState(false),
    [error, setError] = useState(''),
    [removing, setRemoving] = useState(false);
  const run = async (action: () => Promise<unknown>) => {
    if (working) return;
    setWorking(true);
    setError('');
    try {
      await action();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  };
  const status = connectionStatus(detail, installed, setupProblem);
  return (
    <>
      <>
        <button
          className="plugin-back"
          onClick={() => {
            onBack();
            setRemoving(false);
            setError('');
          }}
        >
          <ArrowLeft size={16} />
          All plugins
        </button>
        <div className="plugin-detail-heading">
          <PluginIcon manifest={detail} />
          <div>
            <p className="plugin-eyebrow">{detail.category || 'Custom'}</p>
            <h1>{detail.name}</h1>
            <p>{detail.description}</p>
            {detail.publisher && <p className="plugin-help">By {detail.publisher}</p>}
            {(detail.websiteUrl || detail.privacyUrl) && (
              <div className="app-publisher-links">
                {detail.websiteUrl && (
                  <a href={detail.websiteUrl} target="_blank" rel="noopener noreferrer">
                    Website
                  </a>
                )}
                {detail.privacyUrl && (
                  <a href={detail.privacyUrl} target="_blank" rel="noopener noreferrer">
                    Privacy policy
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="integration-detail-status">
          <span className={`integration-status is-${status.tone}`}>{status.label}</span>
          <span>{status.hint}</span>
        </div>
        {connectionNotice}
        <div className="plugin-detail-layout">
          <div>
            {!detail.connector?.toolkit && (
              <details className="integration-instructions">
                <summary>View workflow instructions</summary>
                <p className="plugin-instructions">{detail.instructions}</p>
              </details>
            )}
            {detail.skills.length > 0 && (
              <section className="plugin-detail-section">
                <h2>Included skills</h2>
                {detail.skills.map((skill) => (
                  <article className="plugin-skill" key={skill.name}>
                    <BookOpen size={18} />
                    <div>
                      <strong>{skill.name}</strong>
                      <p>{skill.description}</p>
                      {installed && (
                        <button
                          disabled={busy || !usablePlugin(installed)}
                          onClick={() =>
                            onUse(installed.id, `/${installed.manifest.slug}:${skill.name} `)
                          }
                        >
                          Use this skill
                          <ArrowUpRight size={13} />
                        </button>
                      )}
                      <details>
                        <summary>View instructions</summary>
                        <p className="plugin-instructions">{skill.instructions}</p>
                      </details>
                    </div>
                  </article>
                ))}
              </section>
            )}
            {installed && detail.connector && (
              <PluginConnection
                key={installed.id}
                plugin={installed}
                ready={ready}
                setupProblem={setupProblem}
                onChanged={onChanged}
                onBrowserConnect={onBrowserConnect}
                browserPending={browserPending}
              />
            )}
          </div>
          <aside className="plugin-detail-sidebar">
            {installed ? (
              <>
                <label className="plugin-check">
                  <input
                    type="checkbox"
                    checked={installed.enabled}
                    disabled={working || busy}
                    onChange={(e) =>
                      void run(() =>
                        pluginAPI.update(installed, e.target.checked, installed.automatic),
                      )
                    }
                  />
                  Enable plugin
                </label>
                <label className="plugin-check">
                  <input
                    type="checkbox"
                    checked={installed.automatic}
                    disabled={working || busy || !installed.enabled}
                    onChange={(e) =>
                      void run(() =>
                        pluginAPI.update(installed, installed.enabled, e.target.checked),
                      )
                    }
                  />
                  Available automatically in chat
                </label>
                <p className="plugin-help">
                  Automatic availability lets the assistant load a relevant workflow. It does not
                  approve external actions.
                </p>
                <button
                  className="primary-button"
                  disabled={busy || !usablePlugin(installed)}
                  onClick={() => onUse(installed.id)}
                >
                  Use in chat
                  <ArrowUpRight size={15} />
                </button>
                {!catalogEntry && (
                  <button
                    className="secondary-button"
                    disabled={working || busy}
                    onClick={() => setEditing(true)}
                  >
                    Edit plugin
                  </button>
                )}
                {!detail.connector?.toolkit && (
                  <DownloadLink
                    className="secondary-button"
                    href={`/api/apps/${installed.id}/export`}
                    download={`${detail.slug}.plugin.json`}
                  >
                    <Download size={15} />
                    Export manifest
                  </DownloadLink>
                )}
                <button
                  className="plugin-remove"
                  disabled={working || busy}
                  onClick={() => setRemoving(true)}
                >
                  <Trash2 size={15} />
                  Remove plugin
                </button>
              </>
            ) : detail.connector?.toolkit ? (
              <button
                className="primary-button"
                disabled={working || busy || !!setupProblem}
                onClick={onConnect}
              >
                Connect account
                <ArrowUpRight size={15} />
              </button>
            ) : null}
          </aside>
        </div>
      </>

      {editing && installed && (
        <PluginEditor
          existing={installed}
          onClose={() => setEditing(false)}
          onInstalled={() => {
            setEditing(false);
            onChanged();
          }}
        />
      )}
      {removing && installed && (
        <Modal
          title="Remove plugin?"
          onClose={() => {
            if (!working) setRemoving(false);
          }}
        >
          <p className="plugin-help">
            Remove “{installed.manifest.name}”? This removes its saved connection, pending actions
            and action history. It does not undo changes already made in external services.
          </p>
          <div className="plugin-dialog-actions">
            <button
              className="secondary-button"
              disabled={working}
              onClick={() => setRemoving(false)}
            >
              Cancel
            </button>
            <button
              className="danger-button"
              disabled={working}
              onClick={() =>
                void run(async () => {
                  await pluginAPI.remove(installed);
                  setRemoving(false);
                  onBack();
                })
              }
            >
              {working ? 'Removing…' : 'Remove plugin'}
            </button>
          </div>
        </Modal>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error} <button onClick={onChanged}>Refresh</button>
        </p>
      )}
    </>
  );
}
