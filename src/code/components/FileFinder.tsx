import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { FileCode2, Search, X } from 'lucide-react';

interface Matches {
  paths: string[];
  limited: boolean;
}

export default function FileFinder({
  close,
  open,
}: {
  close: () => void;
  open: (path: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ query: string; matches?: Matches; error?: string }>();
  const term = query.trim();
  const matches = result?.query === term ? result.matches : undefined;
  const error = result?.query === term ? result.error : '';

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (!term) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void invoke<Matches>('code_find_paths', { query: term })
        .then((matches) => {
          if (current) setResult({ query: term, matches });
        })
        .catch((error: unknown) => {
          if (current) setResult({ query: term, error: String(error) });
        });
    }, 180);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [term]);

  return (
    <dialog
      ref={dialog}
      className="code-file-finder"
      aria-labelledby="file-finder-heading"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id="file-finder-heading">Find a project file</h2>
        <button type="button" aria-label="Close file finder" onClick={close}>
          <X size={17} />
        </button>
      </header>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (matches?.paths.length === 1) open(matches.paths[0]);
        }}
      >
        <label>
          <Search size={16} aria-hidden />
          <input
            ref={search}
            autoFocus
            onKeyDown={(event) => {
              const first = results.current?.querySelector('button');
              if (event.key === 'ArrowDown' && first) {
                event.preventDefault();
                first.focus();
              }
            }}
            type="search"
            aria-label="Search file paths"
            maxLength={200}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by file name or path"
          />
        </label>
      </form>
      <p role="status">
        {!term
          ? 'Enter a file name or path.'
          : error
            ? error
            : !matches
              ? 'Searching…'
              : !matches.paths.length
                ? 'No matching paths.'
                : matches.limited
                  ? 'Showing partial results. Refine your search for more precision.'
                  : `${matches.paths.length} matching ${matches.paths.length === 1 ? 'file' : 'files'}`}
      </p>
      {matches && (
        <ul
          ref={results}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            const items = Array.from(results.current?.querySelectorAll('button') ?? []);
            const from = items.indexOf(event.target as HTMLButtonElement);
            if (from < 0) return;
            event.preventDefault();
            const to = from + (event.key === 'ArrowDown' ? 1 : -1);
            if (to < 0) search.current?.focus();
            else items[to]?.focus();
          }}
        >
          {matches.paths.map((path) => (
            <li key={path}>
              <button type="button" onClick={() => open(path)}>
                <FileCode2 size={15} aria-hidden /> {path}
              </button>
            </li>
          ))}
        </ul>
      )}
    </dialog>
  );
}
