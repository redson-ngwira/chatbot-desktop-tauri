// Project tree (F-01/F-04/F-23/F-18). Lazy via bridge `code_list_files`
// (injected in tests), cached per path; excluded names never render or
// report missing (host fence, footer says so). State lives in this
// mounted component — shell hides, never unmounts (F-01). Folding/
// sticky/reveal math is the pure TreeFolding model; keyboard consumes
// K6 roving (RegionLayout.rovingTabIndex): arrows/Home/End move,
// Right expands, Left collapses/goes parent, Enter opens.
import { useEffect, useRef, useState } from 'react';
import { codeListFiles } from '../bridge/ports/projects.ts';
import type { FileEntry } from '../bridge/shapes/project.ts';
import { rovingTabIndex } from '../shell/RegionLayout.ts';
import {
  ancestorPaths, applyMark, baseName, compareTreeEntries, detectFoldChain,
  expandedForReveal, flattenTree, formatBytes, parentPath, representativeOf,
  revealRowIndex, stickyAncestors, type TreeRow,
} from './TreeFolding.ts';
import './files.css';

export type ListFilesFn = (args: { root: string; path?: string }) => Promise<FileEntry[]>;
export interface TreeReveal { path: string; nonce: number }
export interface ProjectTreeProps {
  /** Project root; null/undefined renders the F-18 no-root state. */
  root?: string | null;
  listFiles?: ListFilesFn;
  selectedPath?: string | null;
  onOpenPath?(path: string, opts: { preview: boolean }): void;
  /** Auto-reveal (F-04): expands ancestors, scrolls the row in. */
  reveal?: TreeReveal | null;
  /** F-24 marks (host-owned per-task state; max two via applyMark). */
  markedPaths?: readonly string[];
  onToggleMark?(path: string): void;
  onOpenFolder?(): void;
  emptyAction?: React.ReactNode;
}
type ChildrenMap = Record<string, FileEntry[]>;

export function ProjectTree(props: ProjectTreeProps) {
  const root = props.root ?? null;
  const listFn: ListFilesFn = props.listFiles ?? codeListFiles;
  const [children, setChildren] = useState<ChildrenMap>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loadingPaths, setLoadingPaths] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [folds, setFolds] = useState<ReadonlyMap<string, readonly string[]>>(new Map());
  const [selected, setSelected] = useState<string | null>(null);
  const [rootLoaded, setRootLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [sticky, setSticky] = useState<TreeRow[]>([]);
  const childrenRef = useRef<ChildrenMap>({});
  const genRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());
  const revealPending = useRef<TreeReveal | null>(null);
  const lastRevealNonce = useRef<number | null>(null);

  const loadDir = async (path: string): Promise<FileEntry[] | null> => {
    const cached = childrenRef.current[path];
    if (cached !== undefined) return cached;
    const gen = genRef.current;
    setLoadingPaths((prev) => new Set(prev).add(path));
    try {
      const entries = await listFn({ root: root as string, ...(path !== '' ? { path } : {}) });
      if (genRef.current !== gen) return null;
      const sorted = [...entries].sort(compareTreeEntries);
      childrenRef.current = { ...childrenRef.current, [path]: sorted };
      setChildren(childrenRef.current);
      setErrors((prev) => {
        if (prev[path] === undefined) return prev;
        const next = { ...prev }; delete next[path]; return next;
      });
      return sorted;
    } catch (error) {
      if (genRef.current !== gen) return null;
      setErrors((prev) => ({ ...prev, [path]: error instanceof Error && error.message !== '' ? error.message : `Could not list ${path || 'the project'}.` }));
      return null;
    } finally {
      if (genRef.current === gen) setLoadingPaths((prev) => { const next = new Set(prev); next.delete(path); return next; });
    }
  };

  const expandDirectory = async (dirPath: string) => {
    if (root === null) return;
    const first = await loadDir(dirPath);
    if (first === null) return;
    // F-23a probe: walk single-directory-child levels (cache-reused).
    const chain = [dirPath];
    let entries = first;
    while (entries.length === 1 && entries[0]?.kind === 'directory') {
      const next = entries[0].path;
      chain.push(next);
      const loaded = await loadDir(next);
      if (loaded === null) break;
      entries = loaded;
    }
    if (chain.length > 1) {
      setFolds((prev) => new Map(prev).set(dirPath, chain));
      setExpanded((prev) => new Set(prev).add(chain[chain.length - 1] as string));
    } else setExpanded((prev) => new Set(prev).add(dirPath));
  };

  const collapseDirectory = (row: TreeRow) => {
    setExpanded((prev) => { const next = new Set(prev); next.delete(row.folded ? row.entryPath : row.path); return next; });
  };

  // Root (re)load: expansion state belongs to the old root (generation).
  useEffect(() => {
    genRef.current += 1;
    childrenRef.current = {};
    setChildren({}); setExpanded(new Set()); setFolds(new Map());
    setSelected(null); setRootLoaded(false); setNotice(null);
    if (root === null) return;
    let alive = true;
    void loadDir('').then(() => { if (alive) setRootLoaded(true); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);

  // F-04 reveal: load ancestor levels root-first, expand, scroll in.
  useEffect(() => {
    const reveal = props.reveal;
    if (reveal == null || root === null || reveal.nonce === lastRevealNonce.current) return;
    lastRevealNonce.current = reveal.nonce;
    revealPending.current = reveal;
    let cancelled = false;
    void (async () => {
      for (const ancestor of ancestorPaths(reveal.path)) {
        if (cancelled) return;
        await loadDir(ancestor);
      }
      if (cancelled) return;
      await loadDir(parentPath(reveal.path));
      if (cancelled) return;
      const nextFolds = new Map(folds);
      for (const ancestor of ancestorPaths(reveal.path)) {
        const chain = detectFoldChain(childrenRef.current, ancestor);
        if (chain !== null) nextFolds.set(ancestor, chain);
      }
      setFolds(nextFolds);
      setExpanded((prev) => expandedForReveal(prev, reveal.path));
      setSelected(reveal.path);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.reveal, root]);

  const rows = flattenTree(children, expanded, folds);

  // Scroll revealed row in; notice honestly when its loaded parent
  // listing has no such row (excluded paths land here, never "missing").
  useEffect(() => {
    const pending = revealPending.current;
    if (pending === null) return;
    const index = revealRowIndex(rows, pending.path);
    if (index >= 0) {
      revealPending.current = null;
      setNotice(null);
      rowRefs.current.get(rows[index]?.path ?? '')?.scrollIntoView({ block: 'center' });
    } else if (children[parentPath(pending.path)] !== undefined) {
      revealPending.current = null;
      setNotice(`${pending.path} is not shown in the tree. Excluded and credential paths are fenced by the host and never listed — open it from quick-open to check.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const updateSticky = () => {
    const container = scrollRef.current;
    if (container === null || container.scrollTop <= 0) { setSticky([]); return; }
    let first = -1;
    rows.forEach((row, i) => {
      if (first >= 0) return;
      const el = rowRefs.current.get(row.path);
      if (el !== undefined && el.offsetTop + el.offsetHeight > container.scrollTop) first = i;
    });
    const next = stickyAncestors(rows, first);
    setSticky((prev) => (prev.map((r) => r.path).join('\n') === next.map((r) => r.path).join('\n') ? prev : next));
  };

  const focusRow = (path: string) => {
    rowRefs.current.get(path)?.focus({ preventScroll: true });
    setSelected(path);
  };

  const activateRow = (row: TreeRow) => {
    setSelected(row.path);
    if (row.kind === 'file') props.onOpenPath?.(row.entryPath, { preview: true });
    else if (row.expanded) collapseDirectory(row);
    else void expandDirectory(row.path);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const index = rows.findIndex((r) => r.path === (selected ?? rows[0]?.path));
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = rovingTabIndex(Math.max(0, index), event.key, rows.length);
      if (rows[next] !== undefined) focusRow((rows[next] as TreeRow).path);
      return;
    }
    const row = rows[index];
    if (row === undefined) return;
    if (event.key === 'ArrowRight' && row.kind === 'directory') {
      event.preventDefault();
      if (!row.expanded) void expandDirectory(row.path);
    } else if (event.key === 'ArrowLeft' && row.kind === 'directory') {
      event.preventDefault();
      if (row.expanded) collapseDirectory(row);
      else {
        const parent = ancestorPaths(row.path).pop();
        if (parent !== undefined) focusRow(representativeOf(rows, parent));
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      activateRow(row);
    }
  };

  if (root === null) {
    return (
      <div className="cm-files-empty">
        <p><strong>Open a project file</strong> — files live inside a project folder.</p>
        {props.onOpenFolder !== undefined ? (
          <button type="button" className="cm-files-btn cm-files-btn--primary" onClick={props.onOpenFolder}>Open folder</button>
        ) : null}
      </div>
    );
  }

  const rootError = errors[''];
  return (
    <div className="cm-tree" data-binding-context="list">
      {sticky.length > 0 ? (
        <div className="cm-tree-sticky" aria-label="Ancestor folders">
          {sticky.map((row) => (
            <button key={row.path} type="button" className="cm-tree-sticky-row" title={row.segments.join(' / ')}
              onClick={() => { rowRefs.current.get(row.path)?.scrollIntoView({ block: 'start' }); focusRow(row.path); }}>
              <span className="cm-tree-twisty" aria-hidden="true">{row.expanded ? '▾' : '▸'}</span>{row.label}/
            </button>
          ))}
        </div>
      ) : null}
      <div className="cm-tree-scroll" ref={scrollRef} role="tree" aria-label="Project files" onScroll={updateSticky} onKeyDown={onKeyDown}>
        {!rootLoaded && rootError === undefined ? <p role="status" className="cm-files-note">Loading files…</p> : null}
        {rootError !== undefined ? (
          <div className="cm-files-state" role="alert">
            <p>{rootError}</p>
            <button type="button" className="cm-files-btn" onClick={() => { delete childrenRef.current['']; void loadDir('').then(() => setRootLoaded(true)); }}>Try again</button>
          </div>
        ) : null}
        {rootLoaded && children[''] !== undefined && children[''].length === 0 && rootError === undefined ? (
          <div className="cm-files-state">
            <p>This folder has no listable files. Excluded and credential paths are hidden by the host fence.</p>
            {props.emptyAction ?? null}
          </div>
        ) : null}
        {rows.map((row) => {
          const isMarked = props.markedPaths?.includes(row.entryPath) === true;
          const rowError = row.kind === 'directory' && row.expanded ? errors[row.entryPath] : undefined;
          const isSelected = (props.selectedPath ?? selected) === row.entryPath;
          return (
            <div key={row.path}>
              <div className={`cm-tree-row${isSelected ? ' cm-tree-row--selected' : ''}`} style={{ paddingLeft: `${row.depth * 14 + 4}px` }} data-tree-path={row.path}>
                <span className="cm-tree-twisty" aria-hidden="true">{row.kind === 'directory' ? (row.expanded ? '▾' : '▸') : '·'}</span>
                <button type="button" role="treeitem" className="cm-tree-label" title={row.segments.join('/')}
                  aria-expanded={row.kind === 'directory' ? row.expanded : undefined} aria-selected={isSelected}
                  ref={(el) => { if (el) rowRefs.current.set(row.path, el); else rowRefs.current.delete(row.path); }}
                  onClick={() => activateRow(row)} onFocus={() => setSelected(row.path)}>
                  {row.label}{row.kind === 'directory' ? '/' : ''}
                </button>
                {row.sizeBytes !== undefined ? <span className="cm-tree-size">{formatBytes(row.sizeBytes)}</span> : null}
                {props.onToggleMark !== undefined && row.kind === 'file' ? (
                  <button type="button" className={`cm-tree-mark${isMarked ? ' cm-tree-mark--on' : ''}`} aria-pressed={isMarked}
                    aria-label={isMarked ? `Unmark ${row.path} for compare` : `Mark ${row.path} for compare`}
                    title="Mark for compare (max two)" onClick={() => props.onToggleMark?.(row.entryPath)}>
                    {isMarked ? 'Marked' : 'Mark'}
                  </button>
                ) : null}
              </div>
              {loadingPaths.has(row.entryPath) ? <p role="status" className="cm-files-note cm-tree-note">Loading {row.label}…</p> : null}
              {rowError !== undefined ? (
                <div className="cm-tree-note" role="alert"><span>{rowError}</span>{' '}
                  <button type="button" className="cm-files-btn" onClick={() => { delete childrenRef.current[row.entryPath]; void loadDir(row.entryPath); }}>Try again</button>
                </div>
              ) : null}
              {row.kind === 'directory' && row.expanded && (children[row.entryPath]?.length ?? 0) === 0 && rowError === undefined ? <p className="cm-tree-note">Empty folder</p> : null}
            </div>
          );
        })}
      </div>
      {notice !== null ? <p className="cm-files-note" role="status">{notice}</p> : null}
      <p className="cm-files-note cm-tree-foot">Excluded and credential paths are hidden by the host fence — a missing name here is not proof it does not exist.</p>
    </div>
  );
}

// Host mark bookkeeping (F-24) re-export: host owns per-task marks.
export { applyMark, baseName };
