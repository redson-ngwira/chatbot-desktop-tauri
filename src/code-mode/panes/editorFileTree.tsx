// Right-hand workspace file tree for the editor pane (split from editorPathNav).

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Folder, FolderOpen, Search } from 'lucide-react';
import { codeListFiles } from '../bridge/ports/projects.ts';
import type { FileEntry } from '../bridge/shapes/project.ts';
import { workspaceLeaf } from '../app/workspaceRoot.ts';
import { resolveProjectRoot } from './projectScope.ts';
import { isTauriAvailable } from './browserPreview.ts';
import { FileGlyph } from './editorPathNav.tsx';

const TREE_WIDTH_KEY = 'redchats.agent.editor-tree-width';
const TREE_MIN = 180;
const TREE_MAX = 440;

interface TreeNode {
  name: string;
  path: string;
  dir: boolean;
  children: TreeNode[];
}

function buildTree(entries: readonly FileEntry[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', dir: true, children: [] };
  const byPath = new Map<string, TreeNode>([['', root]]);
  const ensure = (path: string, dir: boolean): TreeNode => {
    const existing = byPath.get(path);
    if (existing) return existing;
    const parentPath = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    const parent = ensure(parentPath, true);
    const node: TreeNode = { name: path.split('/').pop() ?? path, path, dir, children: [] };
    parent.children.push(node);
    byPath.set(path, node);
    return node;
  };
  for (const entry of entries) ensure(entry.path, entry.kind === 'directory');
  const sortRec = (node: TreeNode) => {
    node.children.sort((a, b) =>
      (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
    node.children.forEach(sortRec);
  };
  sortRec(root);
  return root.children;
}

function ancestorsOf(path: string): string[] {
  const parts = path.split('/');
  const out: string[] = [];
  for (let i = 1; i < parts.length; i++) out.push(parts.slice(0, i).join('/'));
  return out;
}

function TreeRows({ nodes, depth, currentPath, expanded, onToggle, onOpenFile }: {
  nodes: TreeNode[];
  depth: number;
  currentPath: string;
  expanded: ReadonlySet<string>;
  onToggle(path: string): void;
  onOpenFile(path: string): void;
}) {
  return (
    <>
      {nodes.map((node) => {
        if (node.dir) {
          const open = expanded.has(node.path);
          return (
            <div key={node.path}>
              <button type="button" className="rp-nav-row" style={{ paddingLeft: 6 + depth * 14 }}
                aria-expanded={open} onClick={() => onToggle(node.path)}>
                {open ? <ChevronDown size={12} aria-hidden /> : <ChevronRight size={12} aria-hidden />}
                {open ? <FolderOpen size={13} aria-hidden /> : <Folder size={13} aria-hidden />}
                <span>{node.name}</span>
              </button>
              {open ? (
                <TreeRows nodes={node.children} depth={depth + 1} currentPath={currentPath}
                  expanded={expanded} onToggle={onToggle} onOpenFile={onOpenFile} />
              ) : null}
            </div>
          );
        }
        return (
          <button key={node.path} type="button"
            className={`rp-nav-row${node.path === currentPath ? ' is-current' : ''}`}
            style={{ paddingLeft: 6 + depth * 14 + 16 }} title={node.path}
            onClick={() => onOpenFile(node.path)}>
            <FileGlyph name={node.name} />
            <span>{node.name}</span>
          </button>
        );
      })}
    </>
  );
}

export function EditorFileTree({ workspace, currentPath, onOpenFile }: {
  workspace?: string;
  currentPath: string;
  onOpenFile(path: string): void;
}) {
  const [entries, setEntries] = useState<FileEntry[] | null>(null);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(ancestorsOf(currentPath)));
  const [width, setWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(TREE_WIDTH_KEY));
      return saved > 0 ? Math.max(TREE_MIN, Math.min(TREE_MAX, saved)) : 260;
    } catch { return 260; }
  });

  useEffect(() => {
    let cancelled = false;
    if (!isTauriAvailable()) { setEntries([]); return; }
    void (async () => {
      try {
        const root = workspace ?? await resolveProjectRoot();
        const list = await codeListFiles({ root });
        if (!cancelled) setEntries(list);
      } catch {
        if (!cancelled) setEntries([]);
      }
    })();
    return () => { cancelled = true; };
  }, [workspace]);

  useEffect(() => {
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const dir of ancestorsOf(currentPath)) next.add(dir);
      return next;
    });
  }, [currentPath]);

  const tree = useMemo(() => buildTree(entries ?? []), [entries]);
  const needle = query.trim().toLowerCase();
  const flatMatches = useMemo(() => {
    if (!needle || !entries) return null;
    return entries.filter((e) => e.kind !== 'directory' && e.path.toLowerCase().includes(needle));
  }, [entries, needle]);

  const toggle = (path: string) => setExpanded((prev) => {
    const next = new Set(prev);
    if (next.has(path)) next.delete(path); else next.add(path);
    return next;
  });

  const rootLabel = workspace ? workspaceLeaf(workspace) : 'Files';

  return (
    <>
      <div className="rp-tree-resize" role="separator" tabIndex={0} aria-label="Resize file tree"
        aria-orientation="vertical" aria-valuemin={TREE_MIN} aria-valuemax={TREE_MAX} aria-valuenow={width}
        onPointerDown={(e) => { if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const rect = e.currentTarget.parentElement?.getBoundingClientRect();
          if (!rect) return;
          const next = Math.max(TREE_MIN, Math.min(TREE_MAX, rect.right - e.clientX));
          setWidth(next);
          try { localStorage.setItem(TREE_WIDTH_KEY, String(next)); } catch { /* storage unavailable */ }
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          setWidth((w) => Math.max(TREE_MIN, Math.min(TREE_MAX, w + (e.key === 'ArrowLeft' ? 16 : -16))));
        }}
      />
      <div className="rp-file-tree" style={{ width }} aria-label="File explorer">
        <div className="rp-tree-head">
          <span className="rp-tree-root">{rootLabel}</span>
        </div>
        <label className="rp-tree-search">
          <Search size={12} aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter files…" aria-label="Filter files" />
        </label>
        <div className="rp-tree-scroll">
          {entries === null ? (
            <p className="rp-nav-note">Loading files…</p>
          ) : flatMatches ? (
            flatMatches.length === 0 ? <p className="rp-nav-note">No files match.</p> : (
              <>
                {flatMatches.map((entry) => {
                  const name = entry.path.split('/').pop() ?? entry.path;
                  return (
                    <button key={entry.path} type="button"
                      className={`rp-nav-row${entry.path === currentPath ? ' is-current' : ''}`}
                      style={{ paddingLeft: 10 }} title={entry.path}
                      onClick={() => onOpenFile(entry.path)}>
                      <FileGlyph name={name} />
                      <span>{entry.path}</span>
                    </button>
                  );
                })}
              </>
            )
          ) : (
            <TreeRows nodes={tree} depth={0} currentPath={currentPath}
              expanded={expanded} onToggle={toggle} onOpenFile={onOpenFile} />
          )}
        </div>
      </div>
    </>
  );
}
