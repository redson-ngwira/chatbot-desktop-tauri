// "+ Add Marketplace" menu + import/create modals (Customize
// Marketplace page): Create New, Import from GitHub (URL + scope
// modal like the reference), Import from Disk (native picker).
import { useState } from 'react';
import { FolderOpen, Github, Plus, X } from 'lucide-react';
import {
  agentMarketplaceCreate, agentMarketplaceImportDisk, agentMarketplaceImportGithub,
  type PluginScope,
} from '../../bridge/ports/plugins.ts';
import '../pluginSections.css';

type Modal = 'github' | 'create' | null;

export default function MarketplaceAdd({ root, onChanged, onMessage }: {
  root: string | null;
  onChanged(): void;
  onMessage(text: string, error: boolean): void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [scope, setScope] = useState<PluginScope>('user');
  const [busy, setBusy] = useState(false);

  async function act(fn: () => Promise<string>): Promise<void> {
    if (busy || !root) return;
    setBusy(true);
    try {
      const text = await fn();
      onMessage(text, false);
      onChanged();
    } catch (e) {
      onMessage(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(false);
    }
  }

  const scopeField = (
    <label className="cm-plugins-field">
      <span>Scope</span>
      <select value={scope} onChange={(e) => setScope(e.target.value === 'project' ? 'project' : 'user')} aria-label="Marketplace scope">
        <option value="user">User</option>
        <option value="project">Team</option>
      </select>
    </label>
  );

  return (
    <span className="cm-repo-anchor">
      <button type="button" className="cm-customize-tab" aria-haspopup="menu" aria-expanded={menuOpen}
        disabled={!root || busy} onClick={() => setMenuOpen((v) => !v)}>
        <Plus size={13} aria-hidden="true" /> Add Marketplace
      </button>
      {menuOpen ? (
        <span className="cm-plugins-menu" role="menu" aria-label="Add marketplace">
          <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setModal('create'); }}>
            <Plus size={13} aria-hidden="true" /> Create New
            <span className="cm-plugins-menu-sub">Set up a team marketplace</span>
          </button>
          <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setModal('github'); }}>
            <Github size={13} aria-hidden="true" /> Import from GitHub
            <span className="cm-plugins-menu-sub">Add a marketplace from a repository</span>
          </button>
          <button type="button" role="menuitem" disabled={!root || busy} onClick={() => {
            setMenuOpen(false);
            if (root) void act(async () => {
              const info = await agentMarketplaceImportDisk(root, 'user');
              return info ? `Imported marketplace ${info.name}.` : 'Import cancelled.';
            });
          }}>
            <FolderOpen size={13} aria-hidden="true" /> Import from Disk
            <span className="cm-plugins-menu-sub">Add a marketplace from your computer</span>
          </button>
        </span>
      ) : null}

      {modal === 'github' ? (
        <form className="cm-plugins-modal cm-mp-add-modal" onSubmit={(e) => {
          e.preventDefault();
          if (root && url.trim()) {
            const target = url.trim();
            setModal(null);
            void act(async () => {
              const info = await agentMarketplaceImportGithub(root, scope, target);
              return `Imported marketplace ${info.name} with ${info.plugins.length} plugin${info.plugins.length === 1 ? '' : 's'}.`;
            });
          }
        }}>
          <div className="cm-plugins-modal-head">
            <span>Import Marketplace</span>
            <button type="button" aria-label="Close" onClick={() => setModal(null)}><X size={14} aria-hidden="true" /></button>
          </div>
          <label className="cm-plugins-field">
            <span>Repository</span>
            <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)}
              placeholder="Marketplace repository URL" aria-label="Marketplace repository URL" />
          </label>
          {scopeField}
          <div className="cm-plugins-modal-actions">
            <button type="button" onClick={() => setModal(null)}>Cancel</button>
            <button type="submit" className="cm-plugins-primary" disabled={!url.trim() || busy}>Import</button>
          </div>
        </form>
      ) : null}

      {modal === 'create' ? (
        <form className="cm-plugins-modal cm-mp-add-modal" onSubmit={(e) => {
          e.preventDefault();
          if (root && name.trim()) {
            const target = name.trim();
            setModal(null);
            void act(async () => {
              const info = await agentMarketplaceCreate(root, scope, target);
              return `Created marketplace ${info.name}. Add plugins to its .cursor-plugin/marketplace.json, or import this folder on another machine.`;
            });
          }
        }}>
          <div className="cm-plugins-modal-head">
            <span>Create Marketplace</span>
            <button type="button" aria-label="Close" onClick={() => setModal(null)}><X size={14} aria-hidden="true" /></button>
          </div>
          <label className="cm-plugins-field">
            <span>Name</span>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)}
              placeholder="team-marketplace" aria-label="Marketplace name" />
          </label>
          {scopeField}
          <div className="cm-plugins-modal-actions">
            <button type="button" onClick={() => setModal(null)}>Cancel</button>
            <button type="submit" className="cm-plugins-primary" disabled={!name.trim() || busy}>Create</button>
          </div>
        </form>
      ) : null}
    </span>
  );
}
