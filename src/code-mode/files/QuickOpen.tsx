// Quick-open dialog (F-02). The Ctrl/Cmd+P chord (`quick-open.open`)
// is owned by the 15b keyboard dispatch — this surface is its
// consumer: the host flips `open`, this renders the finder over
// `code_find_paths` (injected in tests) with the pinned ranking
// from QuickOpenModel (exact > prefix > name > path) preserved.
// Arrows (K6 roving) move, Enter opens, Esc closes and focus
// returns to the opener (via the surface stack when mounted under
// it, else the host's opener refocus on close).

import { useEffect, useRef, useState } from 'react';
import { codeFindPaths } from '../bridge/ports/projects.ts';
import { rovingTabIndex } from '../shell/RegionLayout.ts';
import { useSurfaceStack, type SurfaceStackApi } from '../shell/SurfaceStack.tsx';
import {
  createPathSearchProvider, type BridgeFindPaths, type RankedPath,
} from './QuickOpenModel.ts';
import './files.css';

/** Surface stack is optional: standalone mounts still Esc-close locally. */
function useOptionalSurfaceStack(): SurfaceStackApi | null {
  try {
    // Hooks rules: useSurfaceStack perpetually throws without a
    // provider, both branches are stable for a given mount tree.
    return useSurfaceStack();
  } catch {
    return null;
  }
}

export interface QuickOpenProps {
  open: boolean;
  /** Project root; results are host-fenced inside it. */
  root?: string | null;
  findPaths?: BridgeFindPaths;
  onClose(): void;
  onOpenPath(path: string): void;
}

export function QuickOpen(props: QuickOpenProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<RankedPath[]>([]);
  const [selected, setSelected] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [footer, setFooter] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const stack = useOptionalSurfaceStack();
  const generationRef = useRef(0);

  useEffect(() => {
    if (!props.open) return;
    setQuery('');
    setResults([]);
    setSelected(0);
    setError(null);
    stack?.pushSurface({ id: 'files-quick-open', kind: 'search', openerId: document.activeElement?.id || undefined });
    return () => { stack?.closeSurface('files-quick-open'); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.open]);

  useEffect(() => {
    if (!props.open || props.root == null) return;
    const generation = ++generationRef.current;
    setLoading(true);
    const provider = createPathSearchProvider({
      root: props.root,
      findPaths: props.findPaths ?? codeFindPaths,
    });
    const timer = setTimeout(() => {
      provider(query).then((result) => {
        if (generationRef.current !== generation) return;
        setResults(result.items);
        setSelected(0);
        setError(null);
        setFooter(
          result.limited
            ? `Showing ${result.items.length} of more matches (${result.omittedCount} omitted by the host cap). ${result.exclusionNote}`
            : result.exclusionNote,
        );
      }).catch((cause: unknown) => {
        if (generationRef.current !== generation) return;
        setResults([]);
        setError(cause instanceof Error && cause.message !== ''
          ? cause.message
          : 'Quick-open search failed.');
      }).finally(() => {
        if (generationRef.current === generation) setLoading(false);
      });
    }, 90);
    return () => clearTimeout(timer);
  }, [props.open, query, props.root, props.findPaths]);

  if (!props.open) return null;

  const choose = (index: number) => {
    const item = results[index];
    if (item === undefined) return;
    props.onOpenPath(item.path);
    props.onClose();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      props.onClose();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      choose(selected);
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      setSelected(rovingTabIndex(selected, event.key, results.length));
    }
  };

  return (
    <div className="cm-quickopen-backdrop" onMouseDown={(e) => {
      if (e.target === e.currentTarget) props.onClose();
    }}>
      <div className="cm-quickopen" role="dialog" aria-modal="true" aria-label="Quick open"
        data-surface-root="files-quick-open"
        ref={(el) => stack?.attachSurface('files-quick-open', el)}>
        <label className="cm-files-sr" htmlFor="cm-quickopen-input">Quick open</label>
        <input id="cm-quickopen-input" ref={(el) => {
          inputRef.current = el;
          if (el !== null) el.focus();
        }} className="cm-quickopen-input" placeholder="Jump to a file…"
          value={query} autoFocus
          aria-label="Quick open"
          role="combobox" aria-expanded={results.length > 0}
          aria-activedescendant={results.length > 0 ? `cm-qo-${selected}` : undefined}
          aria-controls="cm-quickopen-list"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown} />
        {loading ? <p role="status" className="cm-files-note">Searching…</p> : null}
        {error !== null ? <p role="alert" className="cm-files-alert">{error}</p> : null}
        {!loading && error === null && results.length === 0 ? (
          <p className="cm-files-note" role="status">
            {query.trim() === '' ? 'Type to search project files.' : `No files match “${query.trim()}”.`}
          </p>
        ) : null}
        {results.length > 0 ? (
          <ul className="cm-quickopen-list" role="listbox" id="cm-quickopen-list" aria-label="Files">
            {results.map((item, i) => (
              <li key={item.path} id={`cm-qo-${i}`} role="option"
                aria-selected={i === selected}
                className={`cm-quickopen-item${i === selected ? ' cm-quickopen-item--sel' : ''}`}
                onMouseEnter={() => setSelected(i)}
                onClick={() => choose(i)}>
                <span className="cm-quickopen-label">{item.label}</span>
                <span className="cm-quickopen-path">{item.path}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {footer !== null ? <p className="cm-files-note">{footer}</p> : null}
      </div>
    </div>
  );
}
