import { ChevronRight, FileCode2, Folder, Pencil, Search, X } from 'lucide-react';
import { useState } from 'react';
import type { EditorTab, FileEntry } from '../../bridge/types';
import CodeViewerNext from './CodeViewerNext';
import DocumentEditorNext from './DocumentEditorNext';
import FileTreeNext from './FileTreeNext';
import type { CodeDocumentDraft } from './useCodeDocumentsNext';

/**
 * Files pane (rewrite slice: files): open-file tabs, breadcrumb toolbar, read-only
 * viewer / draft editor, and the file tree, composed from props. The integrator owns
 * all state (listings, tabs, loaded document) — this component only renders and
 * forwards `onOpenFile(path, line?)`, `onCloseTab`, `onOpenFolder`, optional
 * `onNavigate`; the tree filter is controlled via `filter`/`onFilter` when supplied,
 * else kept internally. Editing: with `document.text` loaded and no draft, an
 * "Edit file" button (when wired) switches to `DocumentEditorNext` (textarea, dirty
 * indicator, stage error, Stage/Discard, Ctrl/Cmd+S); pass the whole `documents`
 * hook surface or the granular editing props, which win when supplied — with
 * neither, exactly the read-only pane ("Discard edits" = `discard(activeTab)`, no
 * dirty-close confirmation in this slice). Body precedence: active draft → editor;
 * `document.error` → alert; `document.excerpt` near `document.line` → excerpt;
 * no `activeTab` → empty state (toolbar offers Open folder while `!root`);
 * `document.text` unset → loading; otherwise viewer at
 * `document.line ?? selectedLine`. Pane-level `error` is an alert banner above
 * the body, without hiding the tabs or tree.
 */
export interface FilesPaneDocument {
  text?: string;
  excerpt?: string;
  line?: number;
  error?: string;
}

export type FileDocumentNext = FilesPaneDocument;

/**
 * Subset of the `useCodeDocumentsNext` return used for draft editing/staging
 * (`{ draft, edit, setContent, discard, stage, staging, stageError }`, plus
 * optional `document`/`isDirty`); assignable from the hook's inferred return.
 * Every field optional: partial wiring degrades to read-only.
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
  /** Whole documents-hook surface; fallback for `document`, granular props win. */
  documents?: FilesPaneDocumentsNext | null;
  // Granular editing props (override `documents`): draft, enter edit mode
  // (`onEdit` gates the Edit button), textarea change, discard, stage.
  draft?: CodeDocumentDraft | null;
  onEdit?: () => void;
  onDraftChange?: (content: string) => void;
  onDiscard?: (path: string) => void;
  onStage?: () => void | Promise<void>;
  staging?: boolean;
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
  // `document` prop is the source of truth; `documents.document` is fallback only.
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
  const showEditButton = Boolean(
    activeTab && doc?.text !== undefined && !activeDraft && onEditResolved,
  );

  const openFolderButton = !root ? (
    <button type="button" className="cn-btn cn-btn--ghost cn-btn--sm cn-files-pane__open-folder"
      disabled={disabled || !canOpenFolder} onClick={onOpenFolder}>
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
            <button type="button" className="cn-files-tabs__find" onClick={onFind}
              disabled={findDisabled} aria-label="Find a project file">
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
              <button type="button" className="cn-btn cn-btn--ghost cn-btn--sm cn-files-pane__edit"
                disabled={disabled || stagingResolved} onClick={onEditResolved}>
                <Pencil size={14} aria-hidden /> Edit file
              </button>
            )}
            {openFolderButton}
          </div>
        </div>

        {error && <p className="cn-files-pane__error" role="alert">{error}</p>}

        {activeDraft ? (
          <DocumentEditorNext
            key={activeTab}
            path={activeTab}
            draft={activeDraft}
            setContent={onDraftChangeResolved}
            discard={onDiscardResolved}
            stage={onStageResolved}
            staging={stagingResolved}
            stageError={stageErrorResolved}
            isDirty={isDirtyResolved}
            disabled={disabled}
          />
        ) : doc?.error ? (
          <p className="cn-files-pane__message cn-files-pane__message--error" role="alert">
            {doc.error}</p>
        ) : activeTab && doc?.excerpt !== undefined ? (
          <div className="cn-code-viewer-shell">
            <p className="cn-files-pane__message" role="status">
              Read-only excerpt near line {doc.line}</p>
            <pre className="cn-code-source" tabIndex={0}>
              {doc.excerpt}
            </pre>
          </div>
        ) : !activeTab ? (
          <p className="cn-files-pane__message cn-files-pane__message--empty" role="status">
            Open a project file to preview it.</p>
        ) : doc?.text === undefined ? (
          <p className="cn-files-pane__message cn-files-pane__message--loading" role="status">
            Loading file…</p>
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
