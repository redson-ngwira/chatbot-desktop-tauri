import { useState } from 'react';
import { FileCode2, FilePlus2, FileSearch, FileText, Search, Settings } from 'lucide-react';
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

function FileGlyph({ kind }: { kind: RecentFile['kind'] }) {
  if (kind === 'py') return <FileCode2 size={14} className="rp-file-glyph--py" aria-hidden />;
  if (kind === 'ini') return <Settings size={14} className="rp-file-glyph--ini" aria-hidden />;
  return <FileText size={14} className="rp-file-glyph--md" aria-hidden />;
}

export interface FilesPaneProps {
  /** Opening a recent file activates the editor tab (preview wiring). */
  onOpenFile?: (name: string) => void;
}

/**
 * Files pane (screenshot 00_44_21): "Files, Folders…" search over the
 * recents list, with Browse Files / New File actions. Browsing the
 * real tree is not wired in this preview (honestly disabled); recents
 * open the editor tab.
 */
export function FilesPane({ onOpenFile }: FilesPaneProps) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const shown = RECENTS.filter(
    (f) =>
      needle === ''
      || f.name.toLowerCase().includes(needle)
      || (f.folder ?? '').toLowerCase().includes(needle),
  );

  return (
    <div className="rp rp-files" aria-label="Files">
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
          <FileSearch size={15} aria-hidden="true" />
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
      <p className="rp-files-label">Recents</p>
      <ul className="rp-files-recents">
        {shown.map((file) => (
          <li key={file.name}>
            <button
              type="button"
              className="rp-files-recent"
              onClick={() => onOpenFile?.(file.name)}
            >
              <FileGlyph kind={file.kind} />
              <span className="rp-files-recent-name">{file.name}</span>
              {file.folder ? (
                <span className="rp-files-recent-folder">{file.folder}</span>
              ) : null}
            </button>
          </li>
        ))}
        {shown.length === 0 ? (
          <li className="rp-files-empty">No matching files.</li>
        ) : null}
      </ul>
    </div>
  );
}
