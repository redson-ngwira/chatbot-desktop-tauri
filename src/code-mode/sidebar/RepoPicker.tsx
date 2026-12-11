// Cursor-style workspace/repo picker (sidebar "+" and composer
// location button): Recents, named workspaces, This Computer
// (multi-select + workspace naming), Use Existing (path entry),
// New Folder (create local git repo), Remote (honest unavailable).
import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Cloud, Folder, FolderOpen, FolderPlus, Layers, Monitor, Search, X,
} from 'lucide-react';
import type { ProjectInfo } from '../bridge/shapes/project.ts';
import {
  getWorkspaceAccount, loadRememberedProjects, pickWorkspaceFolder, selectWorkspaceProject,
  useWorkspaceState, workspaceLeaf,
} from '../app/workspaceRoot.ts';
import { codeCreateRepo, codePickDirectory } from '../bridge/ports/projects.ts';
import './repoPicker.css';
import {
  defaultParent, displayPath, loadNamedWorkspaces, storeNamedWorkspaces,
  uniquePaths, type NamedWorkspace,
} from './repoPickerModel.ts';

export {
  parseNamedWorkspaces, serializeNamedWorkspaces, type NamedWorkspace,
} from './repoPickerModel.ts';

type Panel = 'root' | 'computer' | 'remote' | 'existing' | 'newfolder';

export function RepoPicker({ open, onClose, accountId, placement = 'down', onOpenFolderSelect }: {
  open: boolean;
  onClose(): void;
  accountId?: string | null;
  placement?: 'down' | 'up';
  onOpenFolderSelect?: () => void;
}) {
  const workspace = useWorkspaceState();
  const [panel, setPanel] = useState<Panel>('root');
  const [query, setQuery] = useState('');
  const [computerQuery, setComputerQuery] = useState('');
  const [multi, setMulti] = useState(true);
  const [checked, setChecked] = useState<string[]>([]);
  const [wsName, setWsName] = useState('');
  const [named, setNamed] = useState<NamedWorkspace[]>(() => loadNamedWorkspaces());
  const [existingPath, setExistingPath] = useState('');
  const [newName, setNewName] = useState('');
  const [newParent, setNewParent] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const account = accountId ?? getWorkspaceAccount() ?? undefined;

  useEffect(() => {
    if (open) {
      setPanel('root'); setError(''); setQuery('');
      void loadRememberedProjects(undefined, account).catch(() => undefined);
    }
  }, [open, account]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  async function selectProject(info: ProjectInfo, afterOpenFolder = false): Promise<void> {
    setError(''); setBusy(true);
    try {
      await selectWorkspaceProject(info, undefined, account);
      onClose();
      if (afterOpenFolder) onOpenFolderSelect?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function openFolderNative(): Promise<void> {
    setError(''); setBusy(true);
    try {
      const info = await pickWorkspaceFolder(undefined, account);
      if (info) { onClose(); onOpenFolderSelect?.(); }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function createRepo(): Promise<void> {
    const parent = newParent || defaultParent(workspace.root);
    if (!parent) { setError('Choose a parent folder first.'); return; }
    if (!account) { setError('Open a folder in the desktop app first, then create a repo there.'); return; }
    setError(''); setBusy(true);
    try {
      const info = await codeCreateRepo({ account, parent, name: newName });
      await selectWorkspaceProject(info, undefined, account);
      onClose();
      onOpenFolderSelect?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function saveNamedWorkspace(): void {
    const name = wsName.trim();
    if (!name || checked.length === 0) return;
    const next = [{ name, roots: [...checked] }, ...named.filter((w) => w.name !== name)];
    setNamed(next);
    storeNamedWorkspaces(next);
    void selectProject({ path: checked[0], name: workspaceLeaf(checked[0]) });
  }

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const recents = workspace.projects.filter((p) =>
    !q || p.name.toLowerCase().includes(q) || p.path.toLowerCase().includes(q));
  const namedVisible = named.filter((w) => !q || w.name.toLowerCase().includes(q));
  const computerRows = uniquePaths(workspace.projects.map((p) => p.path), named.flatMap((w) => w.roots))
    .filter((path) => {
      const needle = computerQuery.trim().toLowerCase();
      return !needle || workspaceLeaf(path).toLowerCase().includes(needle) || path.toLowerCase().includes(needle);
    });

  const header = (title: string) => (
    <div className="cm-repo-head">
      <button type="button" className="cm-repo-back" aria-label="Back" onClick={() => setPanel('root')}><ChevronLeft size={15} aria-hidden /></button>
      <span className="cm-repo-title">{title}</span>
      <button type="button" className="cm-repo-back" aria-label="Close" onClick={onClose}><X size={14} aria-hidden /></button>
    </div>
  );

  return (
    <span ref={anchorRef} className="cm-repo-anchor">
      <span className={`cm-repo-panel cm-repo-panel--${placement}`} role="dialog" aria-label="Choose workspace">
        {error ? <p className="cm-repo-error" role="alert">{error}</p> : null}
        {panel === 'root' ? (
          <>
            <label className="cm-repo-search">
              <Search size={14} aria-hidden />
              <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder="Search repos, cloud environments..." aria-label="Search repos" />
            </label>
            {namedVisible.length > 0 ? <p className="cm-repo-label">Workspaces</p> : null}
            {namedVisible.map((w) => (
              <button key={w.name} type="button" className="cm-repo-row" disabled={busy}
                onClick={() => void selectProject({ path: w.roots[0], name: w.name })}
                title={w.roots.join('\n')}>
                <Layers size={14} aria-hidden /> {w.name}
                <span className="cm-repo-sub">{w.roots.length} folder{w.roots.length === 1 ? '' : 's'}</span>
              </button>
            ))}
            {recents.length > 0 ? <p className="cm-repo-label">Recents</p> : null}
            {recents.map((p) => (
              <button key={p.path} type="button" className="cm-repo-row" disabled={busy}
                title={p.path} onClick={() => void selectProject(p)}>
                <Folder size={14} aria-hidden /> {p.name}
              </button>
            ))}
            {!q && recents.length === 0 && namedVisible.length === 0 ? (
              <p className="cm-repo-empty">No recent folders yet. Open one below.</p>
            ) : null}
            {!q ? (
              <>
                <p className="cm-repo-label">Workspaces</p>
                <button type="button" className="cm-repo-row" onClick={() => { setPanel('computer'); setChecked([]); setWsName(''); }}>
                  <Monitor size={14} aria-hidden /> This Computer <ChevronRight size={14} className="cm-repo-chev" aria-hidden />
                </button>
                <button type="button" className="cm-repo-row" onClick={() => setPanel('remote')}>
                  <Cloud size={14} aria-hidden /> Remote <ChevronRight size={14} className="cm-repo-chev" aria-hidden />
                </button>
                <p className="cm-repo-divider" />
                <button type="button" className="cm-repo-row" onClick={() => setPanel('existing')}>
                  <FolderOpen size={14} aria-hidden /> Use Existing... <ChevronRight size={14} className="cm-repo-chev" aria-hidden />
                </button>
                <button type="button" className="cm-repo-row" onClick={() => { setPanel('newfolder'); setError(''); }}>
                  <FolderPlus size={14} aria-hidden /> New Folder
                </button>
              </>
            ) : null}
          </>
        ) : null}

        {panel === 'computer' ? (
          <>
            {header('This Computer')}
            <label className="cm-repo-search">
              <Search size={14} aria-hidden />
              <input autoFocus value={computerQuery} onChange={(e) => setComputerQuery(e.target.value)}
                placeholder="Search This Computer..." aria-label="Search this computer" />
            </label>
            <label className="cm-repo-row cm-repo-toggle">
              <Folder size={14} aria-hidden />
              <span>Select Multiple</span>
              <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} aria-label="Select multiple folders" />
            </label>
            <p className="cm-repo-divider" />
            {computerRows.map((path) => {
              const on = checked.includes(path);
              return (
                <button key={path} type="button" className="cm-repo-row" title={path} disabled={busy}
                  onClick={() => {
                    if (multi) setChecked((prev) => (on ? prev.filter((p) => p !== path) : [...prev, path]));
                    else void selectProject({ path, name: workspaceLeaf(path) });
                  }}>
                  <Folder size={14} aria-hidden /> {displayPath(path)}
                  {multi ? (
                    <input type="checkbox" readOnly checked={on} tabIndex={-1} aria-hidden="true" className="cm-repo-check" />
                  ) : null}
                </button>
              );
            })}
            {computerRows.length === 0 ? <p className="cm-repo-empty">No folders remembered yet — open one to list it here.</p> : null}
            <p className="cm-repo-divider" />
            <button type="button" className="cm-repo-row" disabled={busy} onClick={() => void openFolderNative()}>
              <FolderOpen size={14} aria-hidden /> Open Folder
            </button>
            <p className="cm-repo-divider" />
            <label className="cm-repo-name-row">
              <input value={wsName} onChange={(e) => setWsName(e.target.value)}
                placeholder="Workspace name" aria-label="Workspace name" />
              <button type="button" className="cm-repo-save" disabled={!wsName.trim() || checked.length === 0 || busy} onClick={saveNamedWorkspace}>
                Save
              </button>
            </label>
            {checked.length > 1 ? (
              <p className="cm-repo-note">Saved as one workspace; the first folder opens now, all stay listed under its name in Recents.</p>
            ) : null}
          </>
        ) : null}

        {panel === 'remote' ? (
          <>
            {header('Remote')}
            <p className="cm-repo-empty">Remote and cloud workspaces aren’t available in Redchats yet. This Computer folders work now.</p>
          </>
        ) : null}

        {panel === 'existing' ? (
          <>
            {header('Use Existing')}
            <label className="cm-repo-search">
              <FolderOpen size={14} aria-hidden />
              <input autoFocus value={existingPath} onChange={(e) => setExistingPath(e.target.value)}
                placeholder="/home/you/projects/my-app" aria-label="Existing folder path" />
            </label>
            <button type="button" className="cm-repo-row" disabled={busy || !existingPath.trim()}
              onClick={() => void selectProject({ path: existingPath.trim(), name: workspaceLeaf(existingPath.trim()) }, true)}>
              <FolderOpen size={14} aria-hidden /> Open this folder
            </button>
            <p className="cm-repo-divider" />
            {recents.map((p) => (
              <button key={p.path} type="button" className="cm-repo-row" disabled={busy} title={p.path}
                onClick={() => void selectProject(p, true)}>
                <Folder size={14} aria-hidden /> {p.name}
              </button>
            ))}
          </>
        ) : null}

        {panel === 'newfolder' ? (
          <>
            {header('New Local Git Repo')}
            <label className="cm-repo-field">
              <span>Name:</span>
              <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)}
                placeholder="my-new-app" aria-label="New repo name" />
            </label>
            <label className="cm-repo-field">
              <span>Parent:</span>
              <span className="cm-repo-parent" title={newParent || defaultParent(workspace.root)}>
                {displayPath(newParent || defaultParent(workspace.root) || 'Choose a folder…')}
              </span>
              <button type="button" className="cm-repo-save" disabled={busy} onClick={() => {
                void codePickDirectory().then((picked) => { if (picked) setNewParent(picked); })
                  .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
              }}>
                Choose…
              </button>
            </label>
            <button type="button" className="cm-repo-create" disabled={busy || !newName.trim()} onClick={() => void createRepo()}>
              {busy ? 'Creating…' : 'Create'}
            </button>
            <button type="button" className="cm-repo-row" onClick={() => setPanel('root')}>Cancel</button>
          </>
        ) : null}
      </span>
    </span>
  );
}
