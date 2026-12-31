import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import { pluginAPI } from './api';
import type { Plugin, PluginManifest } from './types';
const starter: PluginManifest = {
  version: 1,
  slug: 'my-workflow',
  name: '',
  description: '',
  category: 'Custom',
  instructions: '',
  skills: [],
};
export default function PluginEditor({
  onClose,
  onInstalled,
  existing,
  initialManifest,
}: {
  onClose: () => void;
  onInstalled: () => void;
  existing?: Plugin;
  initialManifest?: PluginManifest;
}) {
  const [draft, setDraft] = useState(existing?.manifest ?? initialManifest ?? starter),
    [remote, setRemote] = useState(!!(existing?.manifest.connector ?? initialManifest?.connector)),
    [working, setWorking] = useState(false),
    [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const patch = (key: keyof PluginManifest, value: string) =>
    setDraft((p) => ({ ...p, [key]: value }));
  return (
    <Modal
      title={existing ? 'Edit plugin' : 'Create a plugin'}
      wide
      className="plugin-editor"
      onClose={() => {
        if (!working) onClose();
      }}
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (working) return;
          setWorking(true);
          setError('');
          void (
            existing
              ? pluginAPI.updateManifest(existing, {
                  ...draft,
                  connector: remote ? draft.connector : undefined,
                })
              : pluginAPI.import({ ...draft, connector: remote ? draft.connector : undefined })
          )
            .then(onInstalled)
            .catch((e) => setError(e.message))
            .finally(() => setWorking(false));
        }}
      >
        <p className="plugin-help">
          Bundle instructions and skills, or connect a remote MCP service. App content never grants
          permission to execute external actions.
        </p>
        <div className="plugin-form-columns">
          <label>
            Name
            <input
              data-autofocus
              required
              maxLength={100}
              value={draft.name}
              disabled={working}
              onChange={(e) => patch('name', e.target.value)}
            />
          </label>
          <label>
            Command name
            <input
              required
              pattern="[a-z][a-z0-9-]{1,47}"
              maxLength={48}
              value={draft.slug}
              disabled={working || !!existing}
              onChange={(e) => patch('slug', e.target.value)}
              placeholder="my-workflow"
            />
          </label>
        </div>
        <label>
          Description
          <textarea
            required
            minLength={10}
            maxLength={600}
            value={draft.description}
            disabled={working}
            onChange={(e) => patch('description', e.target.value)}
            placeholder="When should the assistant use this workflow?"
            rows={2}
          />
        </label>
        <label>
          Instructions
          <textarea
            maxLength={16000}
            value={draft.instructions}
            disabled={working}
            onChange={(e) => patch('instructions', e.target.value)}
            placeholder="Describe the workflow, expected output and any constraints."
            rows={5}
          />
        </label>
        <label className="plugin-check">
          <input
            type="checkbox"
            checked={remote}
            disabled={working}
            onChange={(e) => {
              setRemote(e.target.checked);
              if (!draft.connector)
                setDraft((p) => ({ ...p, connector: { endpoint: '', auth: 'oauth' } }));
            }}
          />
          Connect an external service
        </label>
        {remote && draft.connector && (
          <fieldset className="plugin-connector-form">
            <legend>MCP connection</legend>
            <label>
              HTTPS server endpoint
              <input
                type="url"
                required
                value={draft.connector.endpoint}
                disabled={working}
                placeholder="https://example.com/mcp"
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    connector: { ...p.connector!, endpoint: e.target.value },
                  }))
                }
              />
            </label>
            <label>
              Authentication
              <select
                value={draft.connector.auth}
                disabled={working}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    connector: {
                      ...p.connector!,
                      auth: e.target.value as 'none' | 'bearer' | 'oauth',
                    },
                  }))
                }
              >
                <option value="oauth">Sign in with OAuth</option>
                <option value="bearer">Access token</option>
                <option value="none">No authentication</option>
              </select>
            </label>
            {draft.connector.auth === 'oauth' && (
              <details>
                <summary>Registered OAuth client (optional)</summary>
                <p className="plugin-help">
                  Leave these blank to use MCP discovery and dynamic registration. Providers that
                  require a registered client need its public-client ID and endpoints.
                </p>
                {(['clientId', 'authorizationUrl', 'tokenUrl'] as const).map((key) => (
                  <label key={key}>
                    {key === 'clientId'
                      ? 'Client ID'
                      : key === 'authorizationUrl'
                        ? 'Authorization endpoint'
                        : 'Token endpoint'}
                    <input
                      value={draft.connector?.[key] || ''}
                      disabled={working}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          connector: { ...p.connector!, [key]: e.target.value },
                        }))
                      }
                    />
                  </label>
                ))}
                <label>
                  Scopes (space separated)
                  <input
                    value={draft.connector.scopes?.join(' ') || ''}
                    disabled={working}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        connector: {
                          ...p.connector!,
                          scopes: e.target.value.split(/\s+/).filter(Boolean),
                        },
                      }))
                    }
                  />
                </label>
              </details>
            )}
          </fieldset>
        )}
        {draft.skills.length > 0 && (
          <p className="plugin-help">{draft.skills.length} bundled skills imported.</p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <input
          type="file"
          accept="application/json,.json"
          hidden
          ref={picker}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (file.size > 96000) {
              setError('Choose a plugin manifest under 96 KB.');
              return;
            }
            void file
              .text()
              .then((raw) => {
                const value = JSON.parse(raw) as PluginManifest;
                if (
                  value.version !== 1 ||
                  !['slug', 'name', 'description', 'category', 'instructions'].every(
                    (key) => typeof (value as unknown as Record<string, unknown>)[key] === 'string',
                  ) ||
                  !Array.isArray(value.skills) ||
                  value.skills.some(
                    (skill) =>
                      !skill ||
                      typeof skill.name !== 'string' ||
                      typeof skill.description !== 'string' ||
                      typeof skill.instructions !== 'string',
                  ) ||
                  (value.connector &&
                    (typeof value.connector.endpoint !== 'string' ||
                      !['none', 'bearer', 'oauth'].includes(value.connector.auth)))
                )
                  throw Error('Use a version 1 plugin manifest with a skills array.');
                setDraft(value);
                setRemote(!!value.connector);
                setError('');
              })
              .catch(() => setError('This file is not a valid plugin manifest.'));
          }}
        />
        <div className="plugin-dialog-actions">
          <button
            type="button"
            className="secondary-button"
            disabled={working}
            onClick={() => picker.current?.click()}
          >
            <Upload size={15} />
            Import JSON
          </button>
          <span />
          <button type="button" className="secondary-button" disabled={working} onClick={onClose}>
            Cancel
          </button>
          <button className="primary-button" disabled={working}>
            {working ? 'Saving…' : existing ? 'Save changes' : 'Create plugin'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
