// Customize > Plugins: real installed plugins from the host
// (`agent_plugin_list`), with Add (Marketplace / GitHub / Local),
// inline-confirm remove, and a detail view. Installing a plugin
// copies it under ~/.redchats/plugins/local (or the project
// .redchats/plugins), where the existing folder scanners pick its
// skills/agents/commands/rules/hooks up automatically.
import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, Package, Trash2, X } from 'lucide-react';
import {
  agentPluginInstallGithub, agentPluginInstallLocal, agentPluginList, agentPluginRemove,
  type PluginInfo, type PluginScope,
} from '../bridge/ports/plugins.ts';
import { SKILL_CATALOG_CHANGED } from './useProjectContext.ts';
import './plugin-detail.css';
import './pluginSections.css';

const HUES = ['#2f6fed', '#0e9f6e', '#7c3aed', '#d97706', '#2563eb', '#059669'] as const;
function hueFor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return HUES[hash % HUES.length];
}

function componentsSummary(plugin: PluginInfo): string {
  const parts: string[] = [];
  const c = plugin.components;
  if (c.skills.length) parts.push(`${c.skills.length} skill${c.skills.length === 1 ? '' : 's'}`);
  if (c.agents.length) parts.push(`${c.agents.length} agent${c.agents.length === 1 ? '' : 's'}`);
  if (c.commands.length) parts.push(`${c.commands.length} command${c.commands.length === 1 ? '' : 's'}`);
  if (c.rules.length) parts.push(`${c.rules.length} rule${c.rules.length === 1 ? '' : 's'}`);
  if (c.hooks) parts.push('hooks');
  if (c.mcp) parts.push('MCP');
  return parts.join(' · ');
}

export default function PluginSections({ root, query, onBrowseMarketplace, onDone }: {
  root: string | null;
  query: string;
  onBrowseMarketplace?: () => void;
  onDone?: () => void;
}) {
  const [plugins, setPlugins] = useState<PluginInfo[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [githubUrl, setGithubUrl] = useState<string | null>(null);
  const [scope, setScope] = useState<PluginScope>('user');
  const [selected, setSelected] = useState<PluginInfo | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!root) { setPlugins([]); return; }
    try {
      setPlugins(await agentPluginList(root));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPlugins([]);
    }
  }, [root]);

  useEffect(() => { void reload(); }, [reload]);

  async function act(fn: () => Promise<unknown>): Promise<void> {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await fn();
      await reload();
      window.dispatchEvent(new Event(SKILL_CATALOG_CHANGED));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(plugin: PluginInfo): Promise<void> {
    if (!root || confirmRemove !== plugin.path) { setConfirmRemove(plugin.path); return; }
    await act(() => agentPluginRemove(root, plugin.path));
    setConfirmRemove(null);
    if (selected?.path === plugin.path) setSelected(null);
  }

  const needle = query.trim().toLowerCase();
  const visible = (plugins ?? []).filter((p) =>
    !needle || p.name.toLowerCase().includes(needle) || p.description.toLowerCase().includes(needle));

  if (selected) {
    const c = selected.components;
    const groups: [string, string[]][] = [
      ['Skills', c.skills], ['Agents', c.agents], ['Commands', c.commands], ['Rules', c.rules],
    ];
    return (
      <div className="cm-plugin-detail">
        <nav className="cm-plugin-crumbs" aria-label="Breadcrumb">
          <button type="button" className="cm-plugin-crumb" onClick={() => setSelected(null)}>Plugins</button>
          <ChevronRight size={13} aria-hidden="true" />
          <span className="cm-plugin-crumb-current">{selected.displayName ?? selected.name}</span>
        </nav>
        <div className="cm-plugin-head">
          <span className="cm-plugin-icon" aria-hidden="true"><Package size={17} /></span>
          <h2 className="cm-plugin-name">{selected.displayName ?? selected.name}</h2>
          <span className="cm-plugin-imported">{selected.scope === 'project' ? 'Project' : 'User'}</span>
        </div>
        {selected.description ? <p className="cm-plugin-desc">{selected.description}</p> : null}
        <p className="cm-plugin-meta">
          {selected.publisher ? <span>{selected.publisher}</span> : null}
          {selected.version ? <span>v{selected.version}</span> : null}
          <span title={selected.path}>{selected.path}</span>
        </p>
        {error ? <p className="cm-plugins-error" role="alert">{error}</p> : null}
        {groups.filter(([, items]) => items.length > 0).map(([label, items]) => (
          <div key={label}>
            <p className="cm-plugin-section-label">{label} <span>{items.length}</span></p>
            <ul className="cm-plugin-commands">
              {items.map((item) => (
                <li key={item} className="cm-plugin-command">
                  <span className="cm-plugin-command-name">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {c.hooks || c.mcp ? (
          <p className="cm-plugin-meta">
            {c.hooks ? <span>Hooks included</span> : null}
            {c.mcp ? <span>MCP server included</span> : null}
          </p>
        ) : null}
        <p className="cm-plugins-remove-row">
          {confirmRemove === selected.path ? (
            <>
              <span>Remove this plugin?</span>
              <button type="button" className="cm-plugins-danger" disabled={busy} onClick={() => void remove(selected)}>Remove</button>
              <button type="button" onClick={() => setConfirmRemove(null)}>Cancel</button>
            </>
          ) : (
            <button type="button" className="cm-plugins-danger" disabled={busy} onClick={() => void remove(selected)}>
              <Trash2 size={13} aria-hidden="true" /> Remove plugin
            </button>
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="cm-plugins">
      <div className="cm-plugins-head">
        <span className="cm-plugins-title">Installed <span className="cm-customize-count">{plugins?.length ?? 0}</span></span>
        <span className="cm-plugins-head-actions">
          {onDone ? <button type="button" className="cm-plugins-done" onClick={onDone}>Done</button> : null}
          <span className="cm-repo-anchor">
            <button type="button" className="cm-plugins-add" aria-haspopup="menu" aria-expanded={menuOpen}
              disabled={!root || busy} onClick={() => setMenuOpen((v) => !v)}>
              + Add
            </button>
            {menuOpen ? (
              <span className="cm-plugins-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onBrowseMarketplace?.(); }}>From Marketplace</button>
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setGithubUrl(''); }}>From GitHub Repository</button>
                <button type="button" role="menuitem" disabled={!root || busy} onClick={() => {
                  setMenuOpen(false);
                  if (root) void act(async () => { await agentPluginInstallLocal(root, 'user'); });
                }}>
                  From Local Repository
                </button>
              </span>
            ) : null}
          </span>
        </span>
      </div>
      {error ? <p className="cm-plugins-error" role="alert">{error}</p> : null}
      {githubUrl !== null ? (
        <form className="cm-plugins-modal" onSubmit={(e) => {
          e.preventDefault();
          if (root && githubUrl.trim()) {
            const url = githubUrl.trim();
            setGithubUrl(null);
            void act(() => agentPluginInstallGithub(root, scope, url));
          }
        }}>
          <div className="cm-plugins-modal-head">
            <span>Install from GitHub</span>
            <button type="button" aria-label="Close" onClick={() => setGithubUrl(null)}><X size={14} aria-hidden="true" /></button>
          </div>
          <label className="cm-plugins-field">
            <span>Repository</span>
            <input autoFocus value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)}
              placeholder="https://github.com/owner/plugin-repo" aria-label="Plugin repository URL" />
          </label>
          <label className="cm-plugins-field">
            <span>Scope</span>
            <select value={scope} onChange={(e) => setScope(e.target.value === 'project' ? 'project' : 'user')} aria-label="Install scope">
              <option value="user">User</option>
              <option value="project">Project (this workspace)</option>
            </select>
          </label>
          <div className="cm-plugins-modal-actions">
            <button type="button" onClick={() => setGithubUrl(null)}>Cancel</button>
            <button type="submit" className="cm-plugins-primary" disabled={!githubUrl.trim() || busy}>Install</button>
          </div>
        </form>
      ) : null}
      {!root ? (
        <p className="cm-customize-empty">Plugins are available in the desktop app.</p>
      ) : plugins === null ? (
        <p className="cm-customize-empty" role="status">Loading plugins…</p>
      ) : visible.length === 0 ? (
        <p className="cm-customize-empty">
          {needle ? 'No plugins match your search.' : 'No plugins installed yet. Use + Add to install one.'}
        </p>
      ) : (
        <ul className="cm-plugins-list">
          {visible.map((plugin) => (
            <li key={plugin.path} className="cm-plugins-row">
              {confirmRemove === plugin.path ? (
                <span className="cm-plugins-confirm">
                  Remove {plugin.displayName ?? plugin.name}?
                  <button type="button" className="cm-plugins-danger" disabled={busy} onClick={() => void remove(plugin)}>Remove</button>
                  <button type="button" onClick={() => setConfirmRemove(null)}>Cancel</button>
                </span>
              ) : (
                <>
                  <button type="button" className="cm-plugins-remove" aria-label={`Remove ${plugin.name}`}
                    disabled={busy} onClick={() => void remove(plugin)}>
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                  <button type="button" className="cm-plugins-main" onClick={() => setSelected(plugin)}>
                    <span className="cm-plugins-tile" style={{ background: hueFor(plugin.name) }} aria-hidden="true">
                      {plugin.name.charAt(0)}
                    </span>
                    <span className="cm-plugins-text">
                      <span className="cm-customize-row-name">{plugin.displayName ?? plugin.name}</span>
                      <span className="cm-customize-row-desc">
                        {[plugin.publisher, plugin.version ? `v${plugin.version}` : '', componentsSummary(plugin)]
                          .filter(Boolean).join(' · ') || plugin.scope}
                      </span>
                    </span>
                    <span className="cm-plugins-scope">{plugin.scope === 'project' ? 'Project' : 'User'}</span>
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
