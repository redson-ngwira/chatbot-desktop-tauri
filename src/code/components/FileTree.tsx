import { ArrowUp, ChevronRight, File, Folder, Search } from 'lucide-react';
import type { FileEntry } from '../types';

interface Props {
  directory: string;
  disabled: boolean;
  entries: FileEntry[];
  onNavigate: (path: string) => void;
  filter: string;
  active: string;
  onFilter: (value: string) => void;
  onOpen: (path: string) => void;
}

function badge(path: string): string {
  const extension = path.split('.').pop()?.toLowerCase() ?? '';
  const known: Record<string, string> = {
    ts: 'TS',
    tsx: 'TS',
    js: 'JS',
    jsx: 'JS',
    css: '#',
    json: '{}',
    md: 'M↓',
    py: 'PY',
    rs: 'RS',
    go: 'GO',
  };
  return known[extension] ?? '';
}

export default function FileTree({
  entries,
  directory,
  filter,
  active,
  onFilter,
  onOpen,
  onNavigate,
  disabled,
}: Props) {
  const visible = filter
    ? entries.filter((entry) => entry.path.toLowerCase().includes(filter.toLowerCase()))
    : entries;
  return (
    <aside className="code-file-tree">
      <label className="code-filter">
        <Search size={14} />
        <input
          aria-label="Filter files in this folder"
          disabled={disabled}
          value={filter}
          onChange={(event) => onFilter(event.target.value)}
          placeholder="Filter files..."
        />
      </label>
      {directory && (
        <button
          type="button"
          disabled={disabled}
          className="code-tree-parent"
          onClick={() => onNavigate(directory.split('/').slice(0, -1).join('/'))}
        >
          <ArrowUp size={14} aria-hidden /> Parent folder
        </button>
      )}
      <ul aria-label={directory ? `Files in ${directory}` : 'Project files'}>
        {visible.map((entry) => {
          return (
            <li key={entry.path}>
              <button
                className={entry.path === active ? 'is-active' : ''}
                type="button"
                disabled={disabled}
                aria-current={entry.path === active ? 'true' : undefined}
                onClick={() => {
                  if (entry.directory) onNavigate(entry.path);
                  else onOpen(entry.path);
                }}
              >
                {entry.directory ? (
                  <>
                    <ChevronRight size={13} /> <Folder size={13} />
                  </>
                ) : (
                  <>
                    <span className="code-file-badge">{badge(entry.path)}</span>
                    <File size={13} />
                  </>
                )}
                <span>{entry.path.split('/').pop()}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {visible.length === 0 && (
        <p className="code-tree-empty">{filter ? 'No matching files.' : 'No files to display.'}</p>
      )}
    </aside>
  );
}
