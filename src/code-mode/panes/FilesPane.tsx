import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { FileCode2, FileText, Search, Settings } from 'lucide-react';
import {
  filterFileRows, resolveProjectRoot, useProjectFiles, type ProjectFileRow,
} from './projectScope.ts';
import { useFilesChangedRefresh } from './useFilesChangedRefresh.ts';
import { isTauriAvailable } from './browserPreview.ts';
import './panes.css';
import './panes-extra.css';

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
const FIXTURE_ROWS: ProjectFileRow[] = RECENTS.map((f) => ({
  path: f.folder ? `${f.folder}/${f.name}` : f.name,
  name: f.name,
  ...(f.folder ? { folder: f.folder } : {}),
  kind: f.kind,
}));

function FileGlyph({ kind }: { kind: RecentFile['kind'] }) {
  if (kind === 'py') return <FileCode2 size={14} className="rp-file-glyph--py" aria-hidden />;
  if (kind === 'ini') return <Settings size={14} className="rp-file-glyph--ini" aria-hidden />;
  return <FileText size={14} className="rp-file-glyph--md" aria-hidden />;
}

export interface FilesPaneProps {
  /** Opening a file activates the editor tab; receives its project path. */
  onOpenFile?: (path: string) => void;
}

/**
 * Files pane (screenshot 00_44_21): "Files, Folders…" search over the
 * recents list, with Browse Files / New File actions. Inside Tauri the
 * list is the real project tree (`code_list_files` under the cached
 * cwd scope); outside Tauri the fixture recents render unchanged.
 * Browse Files opens the native file picker (`code_open_file`) and
 * opens the pick when it sits inside the workspace. There is no
 * New File action (no host write seam is exposed to this pane) and
 * no back/forward history for a flat file list; both stubs were
 * removed instead of left disabled.
 */
export function FilesPane({ onOpenFile }: FilesPaneProps) {
  const [query, setQuery] = useState('');
  const [browseError, setBrowseError] = useState<string | null>(null);
  const filesState = useProjectFiles(useFilesChangedRefresh());
  const shown = filterFileRows(
    filesState.status === 'ready' ? filesState.rows : FIXTURE_ROWS, query,
  );
  const inTauri = isTauriAvailable();

  const browse = async () => {
    setBrowseError(null);
    try {
      const picked = await invoke<string | null>('code_open_file', {});
      if (!picked) return;
      const root = (await resolveProjectRoot()).replace(/[\\/]+$/, '');
      const rel = picked.startsWith(`${root}/`) ? picked.slice(root.length + 1) : null;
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
          aria-label="Search files and folders"
          placeholder="Files, Folders…"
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
      <p className="rp-files-label">{filesState.status === 'fixture' ? 'Recents' : 'Files'}</p>
      <ul className="rp-files-recents">
        {filesState.status === 'loading' ? (
          <li className="rp-files-empty">Loading files…</li>
        ) : filesState.status === 'error' ? (
          <li className="rp-files-empty">{filesState.error}</li>
        ) : shown.map((file) => (
          <li key={file.path}>
            <button
              type="button"
              className="rp-files-recent"
              onClick={() => onOpenFile?.(file.path)}
            >
              <FileGlyph kind={file.kind} />
              <span className="rp-files-recent-name">{file.name}</span>
              {file.folder ? (
                <span className="rp-files-recent-folder">{file.folder}</span>
              ) : null}
            </button>
          </li>
        ))}
        {filesState.status !== 'loading' && filesState.status !== 'error' && shown.length === 0 ? (
          <li className="rp-files-empty">
            {filesState.status === 'ready' && query.trim() === '' ? 'No files found.' : 'No matching files.'}
          </li>
        ) : null}
      </ul>
      </div>
    </div>
  );
}
