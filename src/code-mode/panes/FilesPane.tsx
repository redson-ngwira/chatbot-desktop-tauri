import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ChevronRight, FileCode2, FileText, Folder, RotateCw, Search, Settings } from 'lucide-react';
import {
  fileGlyphKind, resolveProjectRoot,
} from './projectScope.ts';
import type { FileEntry } from '../bridge/shapes/project.ts';
import { useWorkspaceState } from '../app/workspaceRoot.ts';
import { useWorkspaceDirectory } from './useWorkspaceDirectory.ts';
import { useFilesChangedRefresh } from './useFilesChangedRefresh.ts';
import { isTauriAvailable } from './browserPreview.ts';
import './panes.css';
import './panes-extra.css';
import './filesDirectory.css';

interface RecentFile {
  name: string;
  folder?: string;
  kind: 'py' | 'ini' | 'md';
}

/** Recents list from screenshot 00_44_21 (name + containing folder). */
const RECENTS: RecentFile[] = [
  { name: 'risk.py', folder: 'src', kind: 'py' },
  { name: 'mt5_client.py', folder: 'src', kind: 'py' },
  { name: 'pytest.ini', kind: 'ini' },
  { name: 'test_risk.py', folder: 'tests', kind: 'py' },
  { name: 'README.md', kind: 'md' },
];

/** Fixture rows in the live row shape (outside Tauri only). */
const FIXTURE_ROWS: FileEntry[] = RECENTS.map((f) => ({
  path: f.folder ? `${f.folder}/${f.name}` : f.name,
  kind: 'file',
}));

function FileGlyph({ kind }: { kind: RecentFile['kind'] }) {
  if (kind === 'py') return <FileCode2 size={14} className="rp-file-glyph--py" aria-hidden />;
  if (kind === 'ini') return <Settings size={14} className="rp-file-glyph--ini" aria-hidden />;
  return <FileText size={14} className="rp-file-glyph--md" aria-hidden />;
}

export interface FilesPaneProps {
  /** Opening a file activates the editor tab; receives its project path. */
  onOpenFile?: (path: string) => void;
  workspace?: string;
  directoryTarget?: { path: string; nonce: number; root: string | null } | null;
}

/**
 * Browse one workspace folder at a time. The workspace key resets
 * navigation when the user switches repositories.
 */
export function FilesPane({ onOpenFile, directoryTarget, workspace }: FilesPaneProps) {
  const { root: selectedRoot } = useWorkspaceState();
  const root = workspace ?? selectedRoot;
  const target = directoryTarget?.root === root ? directoryTarget : null;
  return <WorkspaceFiles key={`${root ?? ''}:${target?.nonce ?? 0}`}
    onOpenFile={onOpenFile} workspace={root ?? undefined} initialPath={target?.path ?? ''} />;
}

function WorkspaceFiles({ onOpenFile, initialPath, workspace }: FilesPaneProps & { initialPath: string }) {
  const [path, setPath] = useState(initialPath);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [browseError, setBrowseError] = useState<string | null>(null);
  const inTauri = isTauriAvailable();
  const filesState = useWorkspaceDirectory(path, retry + useFilesChangedRefresh(), inTauri, workspace);
  const entries = inTauri ? (filesState.status === 'ready' ? filesState.page.entries : []) : FIXTURE_ROWS;
  const needle = query.trim().toLowerCase();
  const shown = entries.filter((entry) => {
    const label = inTauri ? entry.path.split('/').at(-1) ?? '' : entry.path;
    return label.toLowerCase().includes(needle);
  });
  const folderParts = path ? path.split('/') : [];
  const navigate = (next: string) => {
    setPath(next);
    setQuery('');
    setBrowseError(null);
  };

  const browse = async () => {
    setBrowseError(null);
    try {
      const picked = await invoke<string | null>('code_open_file', {});
      if (!picked) return;
      const root = (workspace ?? await resolveProjectRoot()).replaceAll('\\', '/').replace(/\/+$/, '');
      const normalized = picked.replaceAll('\\', '/');
      const fold = (value: string) => /^[a-z]:\/|^\/\//i.test(root) ? value.toLowerCase() : value;
      const rel = fold(normalized).startsWith(`${fold(root)}/`) ? normalized.slice(root.length + 1) : null;
      if (!rel) {
        setBrowseError('That file is outside the workspace — open it from a project folder first.');
        return;
      }
      onOpenFile?.(rel);
    } catch (e) {
      setBrowseError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="rp rp-files" aria-label="Files">
      <div className="rp-files-body">
      <div className="rp-files-search">
        <Search size={14} className="rp-files-search-icon" aria-hidden="true" />
        <input
          className="rp-files-input"
          aria-label="Filter the current folder"
          placeholder="Filter this folder…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="rp-files-actions">
        <button
          type="button"
          className="rp-files-action"
          disabled={!inTauri}
          title={inTauri ? 'Browse for a file to open' : 'File browsing needs the desktop app'}
          onClick={() => void browse()}
        >
          <FileText size={15} aria-hidden="true" />
          Browse Files
        </button>
      </div>
      {browseError ? (
        <p className="rp-files-empty" role="alert">{browseError}</p>
      ) : null}
      {inTauri ? (
        <nav className="rp-folder-path" aria-label="Current folder">
          <button type="button" onClick={() => navigate('')} aria-current={path ? undefined : 'location'}>Workspace</button>
          {folderParts.map((part, index) => {
            const target = folderParts.slice(0, index + 1).join('/');
            return (
              <span key={target}>
                <ChevronRight size={12} aria-hidden />
                <button type="button" title={target} onClick={() => navigate(target)}
                  aria-current={target === path ? 'location' : undefined}>{part}</button>
              </span>
            );
          })}
        </nav>
      ) : <p className="rp-files-label">Recents</p>}
      <ul className="rp-files-recents">
        {inTauri && filesState.status === 'loading' ? (
          <li className="rp-files-empty">Loading files…</li>
        ) : inTauri && filesState.status === 'error' ? (
          <li className="rp-files-empty">
            <p role="alert">{filesState.message}</p>
            <button type="button" className="rp-files-action" onClick={() => setRetry((count) => count + 1)}>
              <RotateCw size={14} aria-hidden /> Retry
            </button>
          </li>
        ) : shown.map((file) => (
          <li key={file.path}>
            <button
              type="button"
              className="rp-files-recent"
              disabled={file.kind === 'file' && !onOpenFile}
              onClick={() => file.kind === 'directory' ? navigate(file.path) : onOpenFile?.(file.path)}
            >
              {file.kind === 'directory' ? <Folder size={14} aria-hidden /> : <FileGlyph kind={fileGlyphKind(file.path)} />}
              <span className="rp-files-recent-name">{file.path.split('/').at(-1)}</span>
              {file.kind === 'directory' ? <ChevronRight size={14} aria-hidden /> : null}
            </button>
          </li>
        ))}
        {(!inTauri || filesState.status === 'ready') && shown.length === 0 ? (
          <li className="rp-files-empty">
            {needle ? 'No matching entries.' : 'This folder is empty.'}
          </li>
        ) : null}
      </ul>
      {filesState.status === 'ready' && filesState.page.truncated ? (
        <p className="rp-files-empty">Folder listing limited to 5,000 entries.</p>
      ) : null}
      </div>
    </div>
  );
}
