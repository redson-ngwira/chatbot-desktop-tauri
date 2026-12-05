import { ChevronRight, FileCode2, Folder, Search, X } from 'lucide-react';
import { useState } from 'react';
import type { EditorTab, FileEntry } from '../../bridge/types';
import CodeViewerNext from './CodeViewerNext';
import FileTreeNext from './FileTreeNext';

/**
 * Files pane (rewrite slice: files): open-file tabs, breadcrumb toolbar,
 * read-only viewer, and the file tree, composed from props.
 *
 * The integrator owns all state (listings, tabs, the loaded document) —
 * this component only renders and forwards callbacks:
 * - `onOpenFile(path, line?)` opens a file (tree rows, tab bar); the
 *   optional line is the search-hit line forwarded to the document load.
 * - `onCloseTab(path)` closes a tab.
 * - `onOpenFolder()` is offered in the toolbar when no project is open
 *   (`!root`) and in the empty state.
 * - `onNavigate(path)` (optional) drives breadcrumb segments, the tree
 *   parent button, and flat-mode directory rows.
 * - The tree filter is controlled via `filter`/`onFilter` when supplied;
 *   otherwise the pane keeps internal filter state so the tree still works.
 *
 * Body states, in precedence order (mirroring the old pane):
 * 1. `document.error` → alert line.
 * 2. `document.excerpt` → read-only excerpt near `document.line`
 *    (the large-file / line-target fallback from the old document hook).
 * 3. No `activeTab` → empty state ("Open a project file to preview it.");
 *    the toolbar offers Open folder while no project is open (`!root`).
 * 4. `document.text` not yet loaded → loading line.
 * 5. Otherwise the highlighted viewer, initially at
 *    `document.line ?? selectedLine`.
 *
 * A pane-level `error` (e.g. a failed listing) renders as an alert banner
 * above the body without hiding the tabs or tree. Editing/drafts/staging
 * are intentionally out of this slice: `document` carries read-only shapes
 * only, and the viewer is preview-only.
 */
export interface FilesPaneDocument {
  text?: string;
  excerpt?: string;
  line?: number;
  error?: string;
}

/** Alias matching the document-hook shape name used by the old tree. */
export type FileDocumentNext = FilesPaneDocument;

export interface FilesPaneNextProps {
  entries: FileEntry[];
  tabs: EditorTab[];
  activeTab: string;
  /** Loaded document for `activeTab`; all fields optional (see states above). */
  document?: FilesPaneDocument | null;
  onOpenFile: (path: string, line?: number) => void;
  onCloseTab: (path: string) => void;
  onOpenFolder: () => void;
  /** Current tree directory (`''` = project root). */
  directory?: string;
  /** Project root path; `''`/omitted means no project open (Open folder offered). */
  root?: string;
  filter?: string;
  onFilter?: (value: string) => void;
  onNavigate?: (path: string) => void;
  expandedPaths?: readonly string[] | ReadonlySet<string>;
  onToggleDirectory?: (path: string) => void;
  /** Line to initially show in the viewer when `document.line` is unset. */
  selectedLine?: number;
  /** Whether the tree listing is loading (document loading is derived from `document`). */
  treeLoading?: boolean;
  /** Pane-level error (e.g. failed directory listing), shown as an alert banner. */
  error?: string | null;
  isDirty?: (path: string) => boolean;
  /** Optional find-file button in the tab bar (quick-open UI lives elsewhere). */
  onFind?: () => void;
  canFind?: boolean;
  /** Offering the Open folder button(s) can be disabled with `canOpenFolder={false}`. */
  canOpenFolder?: boolean;
  disabled?: boolean;
}

export default function FilesPaneNext({
  entries,
  tabs,
  activeTab,
  document,
  onOpenFile,
  onCloseTab,
  onOpenFolder,
  directory = '',
  root,
  filter,
  onFilter,
  onNavigate,
  expandedPaths,
  onToggleDirectory,
  selectedLine,
  treeLoading = false,
  error,
  isDirty,
  onFind,
  canFind,
  canOpenFolder = true,
  disabled = false,
}: FilesPaneNextProps) {
  const [internalFilter, setInternalFilter] = useState('');
  const filterValue = filter ?? internalFilter;
  const handleFilter = onFilter ?? setInternalFilter;
  const parts = (activeTab ?? '').split('/').filter(Boolean);
  const doc = document ?? undefined;
  const findDisabled = disabled || canFind === false || (canFind === undefined && root === '');

  const openFolderButton = !root ? (
    <button
      type="button"
      className="cn-btn cn-btn--ghost cn-btn--sm cn-files-pane__open-folder"
      disabled={disabled || !canOpenFolder}
      onClick={onOpenFolder}
    >
      <Folder size={14} aria-hidden /> Open folder
    </button>
  ) : null;

  return (
    <div className="cn-files-pane">
      <div className="cn-files-main">
        <div className="cn-files-tabs" role="group" aria-label="Open files">
          {tabs.map((tab) => {
            const isActiveTab = tab.path === activeTab;
            return (
              <div
                key={tab.path}
                className={isActiveTab ? 'cn-file-tab cn-file-tab--active' : 'cn-file-tab'}
              >
                <button
                  type="button"
                  className="cn-file-tab__select"
                  aria-current={isActiveTab ? 'true' : undefined}
                  disabled={disabled}
                  title={tab.path}
                  onClick={() => onOpenFile(tab.path)}
                >
                  <FileCode2 size={14} aria-hidden />{' '}
                  <span className="cn-file-tab__label">{tab.label}</span>
                  {isDirty?.(tab.path) && (
                    <span className="cn-file-tab__unsaved" aria-label="Unsaved edits">
                      ●
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Close ${tab.path}`}
                  className="cn-file-tab__close"
                  disabled={disabled}
                  onClick={() => onCloseTab(tab.path)}
                >
                  <X size={12} aria-hidden />
                </button>
              </div>
            );
          })}
          {onFind && (
            <button
              type="button"
              className="cn-files-tabs__find"
              onClick={onFind}
              disabled={findDisabled}
              aria-label="Find a project file"
            >
              <Search size={15} aria-hidden />
            </button>
          )}
        </div>

        <div className="cn-files-toolbar">
          <div className="cn-files-breadcrumbs" aria-label="File path">
            {parts.map((part, index) => (
              <span key={`${part}-${index}`} className="cn-files-breadcrumb">
                {index > 0 && <ChevronRight size={12} aria-hidden />}
                {index === parts.length - 1 ? (
                  part
                ) : (
                  <button
                    type="button"
                    className="cn-files-breadcrumb__segment"
                    disabled={disabled || !onNavigate}
                    onClick={() => onNavigate?.(parts.slice(0, index + 1).join('/'))}
                  >
                    {part}
                  </button>
                )}
              </span>
            ))}
          </div>
          {openFolderButton}
        </div>

        {error && (
          <p className="cn-files-pane__error" role="alert">
            {error}
          </p>
        )}

        {doc?.error ? (
          <p className="cn-files-pane__message cn-files-pane__message--error" role="alert">
            {doc.error}
          </p>
        ) : activeTab && doc?.excerpt !== undefined ? (
          <div className="cn-code-viewer-shell">
            <p className="cn-files-pane__message" role="status">
              Read-only excerpt near line {doc.line}
            </p>
            <pre className="cn-code-source" tabIndex={0}>
              {doc.excerpt}
            </pre>
          </div>
        ) : !activeTab ? (
          <p className="cn-files-pane__message cn-files-pane__message--empty" role="status">
            Open a project file to preview it.
          </p>
        ) : doc?.text === undefined ? (
          <p className="cn-files-pane__message cn-files-pane__message--loading" role="status">
            Loading file…
          </p>
        ) : (
          <CodeViewerNext
            key={activeTab}
            path={activeTab}
            content={doc.text}
            initialLine={doc.line ?? selectedLine}
          />
        )}
      </div>

      <FileTreeNext
        directory={directory}
        entries={entries}
        filter={filterValue}
        activeTab={activeTab}
        onFilter={handleFilter}
        onNavigate={onNavigate}
        onToggleDirectory={onToggleDirectory}
        expandedPaths={expandedPaths}
        onOpenFile={(path) => onOpenFile(path)}
        loading={treeLoading}
        disabled={disabled}
      />
    </div>
  );
}
