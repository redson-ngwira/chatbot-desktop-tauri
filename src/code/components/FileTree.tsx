import { ChevronDown, ChevronRight, File, Folder, Search } from 'lucide-react';
import type { FileEntry } from '../types';

interface Props {
  entries: FileEntry[];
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

export default function FileTree({ entries, filter, active, onFilter, onOpen }: Props) {
  const visible = filter
    ? entries.filter((entry) => entry.path.toLowerCase().includes(filter.toLowerCase()))
    : entries;
  return (
    <aside className="code-file-tree">
      <label className="code-filter">
        <Search size={14} />
        <input
          aria-label="Filter files"
          value={filter}
          onChange={(event) => onFilter(event.target.value)}
          placeholder="Filter files..."
        />
      </label>
      <ul>
        {visible.map((entry) => {
          const depth = entry.path.split('/').length - 1;
          return (
            <li key={entry.path}>
              <button
                className={entry.path === active ? 'is-active' : ''}
                style={{ paddingLeft: 8 + depth * 12 }}
                onClick={() => {
                  if (!entry.directory) onOpen(entry.path);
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
        <p className="code-tree-empty">
          {filter ? 'No matching files.' : 'Open a project to browse files.'}
        </p>
      )}
    </aside>
  );
}
