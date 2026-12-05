import type { CSSProperties } from 'react';
import { ArrowUp, ChevronDown, ChevronRight, File, Folder, Search } from 'lucide-react';
import type { FileEntry } from '../../bridge/types';

/**
 * File list for the Files pane (rewrite slice: files).
 *
 * Props-driven and presentation-only: the integrator owns listings and
 * navigation, this component only renders `entries` and fires callbacks.
 *
 * Two directory behaviours are supported, matching the two data shapes an
 * integrator can supply:
 *
 * - Flat (legacy) mode — `onNavigate` without `onToggleDirectory`: entries
 *   are the direct children of `directory` (the old single-folder listing).
 *   Clicking a directory calls `onNavigate(entry.path)`, and the parent
 *   button navigates to the parent of `directory`.
 * - Expand-in-place mode — `onToggleDirectory` (usually with
 *   `expandedPaths`): entries may be a flattened recursive listing. Rows are
 *   indented by depth relative to `directory`, directories get
 *   `aria-expanded`, and entries under a collapsed directory are hidden.
 *   Filtering ignores expansion and shows every match, like the old tree.
 *
 * If neither directory callback is supplied, directory rows are disabled;
 * file rows always call `onOpenFile`.
 */
export interface FileTreeNextProps {
  /** Listing to render (direct children, or a flattened recursive list). */
  entries: FileEntry[];
  /** Current directory path (`''` for the project root listing). */
  directory?: string;
  /** Current filter text (controlled). */
  filter: string;
  onFilter: (value: string) => void;
  /** Path of the active editor tab, highlighted when matched. */
  activeTab?: string;
  /** Alias for `activeTab` (old tree prop name); `activeTab` wins when both are set. */
  active?: string;
  /** Supply `onOpenFile` or its alias `onOpen` (one of the two is required). */
  onOpenFile?: (path: string) => void;
  /** Alias for `onOpenFile` (old tree prop name); `onOpenFile` wins when both are set. */
  onOpen?: (path: string) => void;
  /** Flat-mode navigation: fired for directory rows and the parent-folder button. */
  onNavigate?: (path: string) => void;
  /** Expand-in-place mode: currently expanded directory paths. */
  expandedPaths?: readonly string[] | ReadonlySet<string>;
  /** Expand-in-place mode: fired when a directory row is clicked. */
  onToggleDirectory?: (path: string) => void;
  /** Shows a loading line and suppresses the empty message. */
  loading?: boolean;
  disabled?: boolean;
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

/** Ancestor directories of `path` below `directory` (excluding `path` itself). */
function ancestorDirectories(path: string, directory: string): string[] {
  const segments = path.split('/').filter(Boolean);
  const baseSegments = directory ? directory.split('/').filter(Boolean) : [];
  const ancestors: string[] = [];
  for (let depth = baseSegments.length + 1; depth < segments.length; depth += 1) {
    ancestors.push(segments.slice(0, depth).join('/'));
  }
  return ancestors;
}

/** Indentation depth (0 = direct child of `directory`) for `path`. */
function depthBelow(path: string, directory: string): number {
  const segments = path.split('/').filter(Boolean);
  const baseSegments = directory ? directory.split('/').filter(Boolean) : [];
  return Math.max(0, segments.length - baseSegments.length - 1);
}

export default function FileTreeNext({
  entries,
  directory = '',
  filter,
  onFilter,
  activeTab,
  active,
  onOpenFile,
  onOpen,
  onNavigate,
  expandedPaths,
  onToggleDirectory,
  loading = false,
  disabled = false,
}: FileTreeNextProps) {
  const activePath = activeTab ?? active ?? '';
  const openFile = onOpenFile ?? onOpen;
  const expanded = expandedPaths ? new Set(expandedPaths) : null;

  const query = filter.toLowerCase();
  const visible = entries.filter((entry) => {
    if (query && !entry.path.toLowerCase().includes(query)) return false;
    // Collapsed-ancestor hiding only applies in expand-in-place mode and
    // never while filtering (the old tree showed every match).
    if (expanded && !query) {
      return ancestorDirectories(entry.path, directory).every((ancestor) => expanded.has(ancestor));
    }
    return true;
  });

  const parentPath = directory.split('/').slice(0, -1).join('/');

  return (
    <aside className="cn-file-tree" aria-busy={loading || undefined}>
      <label className="cn-file-tree__filter">
        <Search size={14} aria-hidden />
        <input
          aria-label="Filter files in this folder"
          className="cn-file-tree__filter-input"
          disabled={disabled}
          value={filter}
          onChange={(event) => onFilter(event.target.value)}
          placeholder="Filter files..."
        />
      </label>
      {directory && onNavigate && (
        <button
          type="button"
          disabled={disabled}
          className="cn-file-tree__parent"
          onClick={() => onNavigate(parentPath)}
        >
          <ArrowUp size={14} aria-hidden /> Parent folder
        </button>
      )}
      {loading && (
        <p className="cn-file-tree__message cn-file-tree__message--loading" role="status">
          Loading files…
        </p>
      )}
      <ul
        className="cn-file-tree__list"
        aria-label={directory ? `Files in ${directory}` : 'Project files'}
      >
        {visible.map((entry) => {
          const isActive = entry.path === activePath;
          const depth = depthBelow(entry.path, directory);
          const expandable = entry.directory && Boolean(onToggleDirectory);
          const isExpanded = expanded?.has(entry.path) ?? false;
          const rowStyle =
            depth > 0 ? ({ paddingInlineStart: `${depth * 14}px` } as CSSProperties) : undefined;
          return (
            <li key={entry.path} className="cn-file-tree__item">
              <button
                type="button"
                className={
                  isActive
                    ? 'cn-file-tree__row cn-file-tree__row--active'
                    : 'cn-file-tree__row'
                }
                style={rowStyle}
                disabled={disabled || (entry.directory && !(onToggleDirectory ?? onNavigate))}
                aria-current={isActive ? 'true' : undefined}
                aria-expanded={expandable ? isExpanded : undefined}
                title={entry.path}
                onClick={() => {
                  if (entry.directory) {
                    if (onToggleDirectory) onToggleDirectory(entry.path);
                    else onNavigate?.(entry.path);
                  } else {
                    openFile?.(entry.path);
                  }
                }}
              >
                {entry.directory ? (
                  <>
                    {expandable && isExpanded ? (
                      <ChevronDown size={13} aria-hidden />
                    ) : (
                      <ChevronRight size={13} aria-hidden />
                    )}
                    <Folder size={13} aria-hidden />
                  </>
                ) : (
                  <>
                    <span className="cn-file-tree__badge" aria-hidden="true">
                      {badge(entry.path)}
                    </span>
                    <File size={13} aria-hidden />
                  </>
                )}
                <span className="cn-file-tree__name">{entry.path.split('/').pop()}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {visible.length === 0 && !loading && (
        <p className="cn-file-tree__message cn-file-tree__message--empty" role="status">
          {filter ? 'No matching files.' : 'No files to display.'}
        </p>
      )}
    </aside>
  );
}
