import { useState } from 'react';
import { ArrowLeft, ArrowRight, FileCode2, FilePlus2, FileText, Search, Settings } from 'lucide-react';
import { filterFileRows, useProjectFiles, type ProjectFileRow } from './projectScope.ts';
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
 * Browse Files / New File stay honestly disabled in both modes.
 */
export function FilesPane({ onOpenFile }: FilesPaneProps) {
  const [query, setQuery] = useState('');
  const filesState = useProjectFiles();
  const shown = filterFileRows(
    filesState.status === 'ready' ? filesState.rows : FIXTURE_ROWS, query,
  );

  return (
    <div className="rp rp-files" aria-label="Files">
      <div className="rp-crumbs" aria-label="Files navigation">
        <button type="button" className="rp-icon-btn" aria-label="Files back"
          title="Files history isn't available in this preview" disabled>
          <ArrowLeft aria-hidden />
        </button>
        <button type="button" className="rp-icon-btn" aria-label="Files forward"
          title="Files history isn't available in this preview" disabled>
          <ArrowRight aria-hidden />
        </button>
      </div>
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
          aria-disabled="true"
          title="File browser isn't available in this preview"
          onClick={(event) => event.preventDefault()}
        >
          <FileText size={15} aria-hidden="true" />
          Browse Files
        </button>
        <button
          type="button"
          className="rp-files-action"
          aria-disabled="true"
          title="Creating files isn't available in this preview"
          onClick={(event) => event.preventDefault()}
        >
          <FilePlus2 size={15} aria-hidden="true" />
          New File
        </button>
      </div>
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
