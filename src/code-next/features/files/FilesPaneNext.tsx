import { ChevronRight, ClipboardList, FileCode2, Folder, Pencil, Search, X } from 'lucide-react';
import { useState } from 'react';
import type { EditorTab, FileEntry } from '../../bridge/types';
import CodeViewerNext from './CodeViewerNext';
import FileTreeNext from './FileTreeNext';
import type { CodeDocumentDraft } from './useCodeDocumentsNext';

/**
 * Files pane (rewrite slice: files): open-file tabs, breadcrumb toolbar,
 * read-only viewer / draft editor, and the file tree, composed from props.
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
 * Editing/staging (parity with the old pane + `Editor`): when the loaded
 * `document.text` is present and there is no draft, an "Edit file" button
 * appears in the toolbar and calls the edit handler, which puts the
 * documents hook into draft mode. The draft then replaces the viewer with
 * a textarea editor (draft `content`, stage error alert, dirty indicator,
 * Stage / Discard actions, Ctrl/Cmd+S to stage). The viewer stays
 * read-only otherwise. Wiring is optional and backward compatible — pass
 * either the whole documents-hook surface as `documents` (e.g.
 * `documents={documents}` from `useCodeDocumentsNext`, keeping the
 * existing `document={documents.document}` prop) or the granular editing
 * props (`draft`, `onEdit`, `onDraftChange`, `onDiscard`, `onStage`,
 * `staging`, `stageError`), which take precedence over `documents` when
 * supplied. With neither, no Edit button/editor is offered and behaviour
 * is exactly the previous read-only pane. "Discard edits" calls
 * `discard(activeTab)` directly (the old pane's dirty-close confirmation
 * dialog is not ported in this slice); both actions are disabled while
 * `staging`.
 *
 * Body states, in precedence order (mirroring the old pane):
 * 0. Active draft present → draft editor (textarea + stage actions).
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
 * above the body without hiding the tabs or tree.
 */
export interface FilesPaneDocument {
  text?: string;
  excerpt?: string;
  line?: number;
  error?: string;
}

/** Alias matching the document-hook shape name used by the old tree. */
export type FileDocumentNext = FilesPaneDocument;

/**
 * Documents-hook surface consumed by this pane — the subset of the
 * `useCodeDocumentsNext` return value needed for draft editing/staging:
 * `{ draft, edit, setContent, discard, stage, staging, stageError }`
 * (plus optional `document`/`isDirty` fallbacks). Every field is optional
 * so a partially wired object degrades to read-only instead of breaking;
 * the Edit button/editor actions appear only when their handlers exist.
 * The hook's inferred return type is assignable to this interface.
 */
export interface FilesPaneDocumentsNext {
  document?: FilesPaneDocument | null;
  draft?: CodeDocumentDraft | null;
  edit?: () => void;
  setContent?: (content: string) => void;
  discard?: (path: string) => void;
  stage?: () => void | Promise<void>;
  staging?: boolean;
  stageError?: string;
  isDirty?: (path: string) => boolean;
}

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
  /**
   * Whole documents-hook surface (`useCodeDocumentsNext` return), as an
   * alternative to the granular editing props below. Granular props win
   * when supplied. `document` here is only a fallback for the `document`
   * prop above, which remains the source of truth for the body.
   */
  documents?: FilesPaneDocumentsNext | null;
  /** Active-tab draft (`useCodeDocumentsNext`'s `draft`); overrides `documents.draft`. */
  draft?: CodeDocumentDraft | null;
  /** Enter draft edit mode (`edit`); the Edit button shows only when supplied. */
  onEdit?: () => void;
  /** Draft textarea change (`setContent`). */
  onDraftChange?: (content: string) => void;
  /** Discard the draft for a path (`discard`, hook signature `(file) => void`). */
  onDiscard?: (path: string) => void;
  /** Stage the active draft for review (`stage`). */
  onStage?: () => void | Promise<void>;
  /** Whether a stage request is in flight (`staging`). */
  staging?: boolean;
  /** Last staging failure for the active tab (`stageError`; `''`/`null` = none). */
  stageError?: string | null;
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
  documents,
  draft: draftProp,
  onEdit,
  onDraftChange,
  onDiscard,
  onStage,
  staging,
  stageError,
  onFind,
  canFind,
  canOpenFolder = true,
  disabled = false,
}: FilesPaneNextProps) {
  const [internalFilter, setInternalFilter] = useState('');
  const filterValue = filter ?? internalFilter;
  const handleFilter = onFilter ?? setInternalFilter;
  const parts = (activeTab ?? '').split('/').filter(Boolean);
  // The `document` prop stays the source of truth; `documents.document`
  // is only a fallback so passing the hook surface alone also works.
  const doc = document ?? documents?.document ?? undefined;
  const findDisabled = disabled || canFind === false || (canFind === undefined && root === '');

  // Editing surface: granular props override the `documents` object.
  const resolvedDraft = draftProp !== undefined ? draftProp : documents?.draft;
  const onEditResolved = onEdit ?? documents?.edit;
  const onDraftChangeResolved = onDraftChange ?? documents?.setContent;
  const onDiscardResolved = onDiscard ?? documents?.discard;
  const onStageResolved = onStage ?? documents?.stage;
  const stagingResolved = staging ?? documents?.staging ?? false;
  const stageErrorResolved = stageError ?? documents?.stageError ?? '';
  const isDirtyResolved = isDirty ?? documents?.isDirty;
  const activeDraft = activeTab && resolvedDraft ? resolvedDraft : undefined;
  // Dirty = draft content differs from its newline-normalized original
  // (mirrors the hook's `isDirty`); prefer the supplied `isDirty` when present.
  const activeDirty = activeDraft
    ? isDirtyResolved
      ? isDirtyResolved(activeTab)
      : activeDraft.content !== activeDraft.original.replace(/\r\n?/g, '\n')
    : false;
  const showEditButton = Boolean(
    activeTab && doc?.text !== undefined && !activeDraft && onEditResolved,
  );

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
                  {isDirtyResolved?.(tab.path) && (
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
          <div className="cn-files-toolbar__actions">
            {showEditButton && (
              <button
                type="button"
                className="cn-btn cn-btn--ghost cn-btn--sm cn-files-pane__edit"
                disabled={disabled || stagingResolved}
                onClick={onEditResolved}
              >
                <Pencil size={14} aria-hidden /> Edit file
              </button>
            )}
            {openFolderButton}
          </div>
        </div>

        {error && (
          <p className="cn-files-pane__error" role="alert">
            {error}
          </p>
        )}

        {activeDraft ? (
          <form
            key={activeTab}
            className={
              activeDirty
                ? 'cn-code-document-editor cn-code-document-editor--dirty'
                : 'cn-code-document-editor'
            }
            onSubmit={(event) => {
              event.preventDefault();
              void onStageResolved?.();
            }}
          >
            <textarea
              className="cn-code-document-editor__input"
              aria-label={`Edit ${activeTab}`}
              value={activeDraft.content ?? ''}
              onChange={(event) => onDraftChangeResolved?.(event.target.value)}
              disabled={disabled || stagingResolved}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                  event.preventDefault();
                  if (!stagingResolved && activeDirty) void onStageResolved?.();
                }
              }}
            />
            {activeDirty && (
              <p className="cn-code-document-editor__dirty">
                <span className="cn-code-document-editor__dirty-dot" aria-hidden>
                  ●
                </span>{' '}
                Unsaved changes
              </p>
            )}
            {stageErrorResolved && (
              <p className="cn-code-document-editor__error" role="alert">
                {stageErrorResolved}
              </p>
            )}
            <div className="cn-code-document-actions">
              <button
                type="submit"
                className="cn-btn cn-btn--sm cn-code-document-actions__stage"
                disabled={!activeDirty || stagingResolved || disabled || !onStageResolved}
              >
                <ClipboardList size={15} aria-hidden />{' '}
                {stagingResolved ? 'Staging…' : 'Stage for review'}
              </button>
              <button
                type="button"
                className="cn-btn cn-btn--ghost cn-btn--sm cn-code-document-actions__discard"
                onClick={() => onDiscardResolved?.(activeTab)}
                disabled={stagingResolved || disabled || !onDiscardResolved}
              >
                <X size={15} aria-hidden /> Discard edits
              </button>
            </div>
          </form>
        ) : doc?.error ? (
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
