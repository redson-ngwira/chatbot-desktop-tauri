import type { FileEntry } from '../types';

interface Props {
  directory: string;
  entries: FileEntry[];
  query: string;
  searchResult: string;
  onQuery: (value: string) => void;
  onDirectory: (path: string) => void;
  onFile: (path: string) => void;
  onSearch: () => void;
}

export default function FileTree({
  directory,
  entries,
  query,
  searchResult,
  onQuery,
  onDirectory,
  onFile,
  onSearch,
}: Props) {
  const parts = directory.split('/').filter(Boolean);
  return (
    <aside className="code-files">
      <div className="code-crumbs">
        <button onClick={() => onDirectory('')}>Root</button>
        {parts.map((part, index) => (
          <span key={`${part}-${index}`}>
            /{' '}
            <button onClick={() => onDirectory(parts.slice(0, index + 1).join('/'))}>
              {part}
            </button>
          </span>
        ))}
      </div>
      <ul>
        {entries.map((entry) => (
          <li key={entry.path}>
            <button
              onClick={() => {
                if (entry.directory) onDirectory(entry.path);
                else onFile(entry.path);
              }}
            >
              {entry.directory ? `${entry.path.split('/').pop()}/` : entry.path.split('/').pop()}
            </button>
          </li>
        ))}
      </ul>
      <div className="code-search">
        <input
          aria-label="Search source"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Search text"
        />
        <button onClick={onSearch}>Search</button>
      </div>
      {searchResult && <pre className="code-search-result">{searchResult}</pre>}
    </aside>
  );
}
