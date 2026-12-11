// Editor navigation surfaces (Cursor IDE parity):
// - CrumbNavigator: dropdown tree under a breadcrumb folder segment
//   (lazy per-directory listings via code_list_directory).
// - EditorFileTree: right-hand workspace file tree inside the
//   editor pane (flat recursive listing built into a tree), with a
//   drag-resizable width persisted locally.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Folder, FolderOpen, PanelRight, Search,
} from 'lucide-react';
import { codeListDirectory, codeListFiles } from '../bridge/ports/projects.ts';
import type { FileEntry } from '../bridge/shapes/project.ts';
import { workspaceLeaf } from '../app/workspaceRoot.ts';
import { resolveProjectRoot } from './projectScope.ts';
import { isTauriAvailable } from './browserPreview.ts';
import './editorNav.css';

const TREE_WIDTH_KEY = 'redchats.agent.editor-tree-width';
const TREE_MIN = 180;
const TREE_MAX = 440;

function extGlyph(name: string): { label: string; color: string } {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'js' || ext === 'mjs' || ext === 'cjs') return { label: 'JS', color: '#d97a06' };
  if (ext === 'ts' || ext === 'tsx') return { label: 'TS', color: '#2f6fed' };
  if (ext === 'css' || ext === 'scss') return { label: '#', color: '#c62f8f' };
  if (ext === 'html' || ext === 'htm') return { label: '<>', color: '#e5484d' };
  if (ext === 'py') return { label: 'PY', color: '#2f6fed' };
  if (ext === 'json') return { label: '{}', color: '#8a6d1a' };
  if (ext === 'md') return { label: 'MD', color: '#6e6e6e' };
  if (ext === 'rs') return { label: 'RS', color: '#b3552f' };
  return { label: '·', color: '#9c9c94' };
}

export function FileGlyph({ name }: { name: string }) {
  const glyph = extGlyph(name);
  return (
    <span className="rp-nav-glyph" style={{ color: glyph.color }} aria-hidden="true">
      {glyph.label}
    </span>
  );
}

interface DirRowsProps {
  root: string;
  dirPath: string;
  depth: number;
  currentPath: string;
  expanded: ReadonlySet<string>;
  onToggle(dir: string): void;
  onOpenFile(path: string): void;
}

/** Lazily-loaded recursive directory rows (breadcrumb dropdown). */
function DirRows({ root, dirPath, depth, currentPath, expanded, onToggle, onOpenFile }: DirRowsProps) {
  const [entries, setEntries] = useState<FileEntry[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!isTauriAvailable()) { setEntries([]); return; }
    codeListDirectory({ root, path: dirPath })
      .then((page) => { if (!cancelled) setEntries(page.entries); })
      .catch(() => { if (!cancelled) setEntries([]); });
    return () => { cancelled = true; };
  }, [root, dirPath]);

  if (entries === null) return <p className="rp-nav-note">Loading…</p>;
  const dirs = entries.filter((e) => e.kind === 'directory');
  const files = entries.filter((e) => e.kind !== 'directory');
  // Folders first (Cursor order), then files; alphabetical within each.
  const byName = (a: FileEntry, b: FileEntry) => a.path.localeCompare(b.path);
  return (
    <>
      {[...dirs.sort(byName), ...files.sort(byName)].map((entry) => {
        const name = entry.path.split('/').pop() ?? entry.path;
        if (entry.kind === 'directory') {
          const open = expanded.has(entry.path);
          return (
            <div key={entry.path}>
              <button type="button" className="rp-nav-row" style={{ paddingLeft: 6 + depth * 14 }}
                aria-expanded={open} onClick={() => onToggle(entry.path)}>
                {open ? <ChevronDown size={12} aria-hidden /> : <ChevronRight size={12} aria-hidden />}
                {open ? <FolderOpen size={13} aria-hidden /> : <Folder size={13} aria-hidden />}
                <span>{name}</span>
              </button>
              {open ? (
                <DirRows root={root} dirPath={entry.path} depth={depth + 1} currentPath={currentPath}
                  expanded={expanded} onToggle={onToggle} onOpenFile={onOpenFile} />
              ) : null}
            </div>
          );
        }
        return (
          <button key={entry.path} type="button"
            className={`rp-nav-row${entry.path === currentPath ? ' is-current' : ''}`}
            style={{ paddingLeft: 6 + depth * 14 + 16 }} title={entry.path}
            onClick={() => onOpenFile(entry.path)}>
            <FileGlyph name={name} />
            <span>{name}</span>
          </button>
        );
      })}
      {entries.length === 0 ? <p className="rp-nav-note">Empty folder</p> : null}
    </>
  );
}

export function CrumbNavigator({ workspace, dirPath, currentPath, onOpenFile, onClose }: {
  workspace?: string;
  dirPath: string;
  currentPath: string;
  onOpenFile(path: string): void;
  onClose(): void;
}) {
  const [root, setRoot] = useState<string | null>(workspace ?? null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set([dirPath]));
  useEffect(() => {
    if (workspace) { setRoot(workspace); return; }
    let cancelled = false;
    void resolveProjectRoot().then((r) => { if (!cancelled) setRoot(r); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [workspace]);

  const toggle = (dir: string) => setExpanded((prev) => {
    const next = new Set(prev);
    if (next.has(dir)) next.delete(dir); else next.add(dir);
    return next;
  });

  return (
    <div className="rp-nav-dropdown" role="menu" aria-label={`Files in ${dirPath}`}>
      <p className="rp-nav-dropdown-path">{dirPath}</p>
      {root ? (
        <DirRows root={root} dirPath={dirPath} depth={0} currentPath={currentPath}
          expanded={expanded} onToggle={toggle} onOpenFile={onOpenFile} />
      ) : (
        <p className="rp-nav-note">Loading…</p>
      )}
      <button type="button" className="rp-nav-row rp-nav-close" onClick={onClose}>Close</button>
    </div>
  );
}

export interface EditorCrumbsProps {
  crumbs: string[];
  canBack: boolean;
  canForward: boolean;
  backTitle: string;
  forwardTitle: string;
  onBack(): void;
  onForward(): void;
  findOpen: boolean;
  findDisabled: boolean;
  onToggleFind(): void;
  treeOpen: boolean;
  onToggleTree(): void;
  openCrumb: number | null;
  onCrumbClick(index: number): void;
  crumbMenu: ReactNode;
}

/** Editor breadcrumb bar: history buttons, clickable folder
 * segments (dropdown navigator), find + file-tree toggles. */
export function EditorCrumbs(props: EditorCrumbsProps) {
  const { crumbs } = props;
  return (
    <div className="rp-crumbs" aria-label="Breadcrumb">
      <button type="button" className="rp-icon-btn" aria-label="Editor back"
        title={props.backTitle} disabled={!props.canBack} onClick={props.onBack}>
        <ArrowLeft aria-hidden />
      </button>
      <button type="button" className="rp-icon-btn" aria-label="Editor forward"
        title={props.forwardTitle} disabled={!props.canForward} onClick={props.onForward}>
        <ArrowRight aria-hidden />
      </button>
      {crumbs.map((c, i) => (
        <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          {i > 0 && <ChevronRight aria-hidden />}
          {i < crumbs.length - 1 ? (
            <button type="button" className="rp-crumb-btn" aria-haspopup="menu"
              aria-expanded={props.openCrumb === i} title={`Browse ${crumbs.slice(0, i + 1).join('/')}`}
              onClick={() => props.onCrumbClick(i)}>{c}</button>
          ) : (
            <span className={i === crumbs.length - 1 ? 'rp-crumb-last' : undefined}>{c}</span>
          )}
        </span>
      ))}
      {props.crumbMenu}
      <span className="rp-crumbs-spacer" />
      <button type="button" className="rp-icon-btn" aria-label="Search in file"
        aria-pressed={props.findOpen}
        title={props.findDisabled ? 'Open a file to search it' : 'Find in file'}
        disabled={props.findDisabled} onClick={props.onToggleFind}>
        <Search aria-hidden />
      </button>
      <button type="button" className="rp-icon-btn" aria-label="Toggle file explorer"
        aria-pressed={props.treeOpen}
        title={props.treeOpen ? 'Hide file explorer' : 'Show file explorer'}
        onClick={props.onToggleTree}>
        <PanelRight aria-hidden />
      </button>
    </div>
  );
}
