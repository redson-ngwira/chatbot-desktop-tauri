import { ClipboardList, X } from 'lucide-react';
import type { CodeDocumentDraft } from './useCodeDocumentsNext';

/**
 * Draft document editor (extracted from `FilesPaneNext`): the textarea
 * form shown in place of the read-only viewer while the active tab has
 * a draft. Props mirror the `useCodeDocumentsNext` return surface
 * (`draft`, `setContent`, `discard`, `stage`, `staging`, `stageError`,
 * `isDirty`) plus the edited `path`; every handler is optional so a
 * partially wired pane degrades to a disabled editor instead of
 * breaking. The caller keys this component by path (remount per tab,
 * as the inline form's `key={activeTab}` did).
 *
 * Dirty = draft content differs from its newline-normalized original
 * (mirrors the hook's `isDirty`); the supplied `isDirty` wins when
 * present. Ctrl/Cmd+S stages a dirty draft without submitting the
 * form. Both actions are disabled while `staging`.
 */
export interface DocumentEditorNextProps {
  /** File being edited (`path` in the documents hook). */
  path: string;
  /** Active-tab draft (`draft`). */
  draft: CodeDocumentDraft;
  /** Draft textarea change (`setContent`). */
  setContent?: (content: string) => void;
  /** Discard the draft for a path (`discard`). */
  discard?: (path: string) => void;
  /** Stage the active draft for review (`stage`). */
  stage?: () => void | Promise<void>;
  /** Whether a stage request is in flight (`staging`). */
  staging?: boolean;
  /** Last staging failure for the active tab (`stageError`; `''`/`null` = none). */
  stageError?: string | null;
  /** Hook dirty check (`isDirty`); falls back to content vs. normalized original. */
  isDirty?: (path: string) => boolean;
  disabled?: boolean;
}

export default function DocumentEditorNext({
  path,
  draft,
  setContent,
  discard,
  stage,
  staging = false,
  stageError = '',
  isDirty,
  disabled = false,
}: DocumentEditorNextProps) {
  // Dirty = draft content differs from its newline-normalized original
  // (mirrors the hook's `isDirty`); prefer the supplied `isDirty` when present.
  const activeDirty = isDirty
    ? isDirty(path)
    : draft.content !== draft.original.replace(/\r\n?/g, '\n');

  return (
    <form
      className={
        activeDirty
          ? 'cn-code-document-editor cn-code-document-editor--dirty'
          : 'cn-code-document-editor'
      }
      onSubmit={(event) => {
        event.preventDefault();
        void stage?.();
      }}
    >
      <textarea
        className="cn-code-document-editor__input"
        aria-label={`Edit ${path}`}
        value={draft.content ?? ''}
        onChange={(event) => setContent?.(event.target.value)}
        disabled={disabled || staging}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            if (!staging && activeDirty) void stage?.();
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
      {stageError && (
        <p className="cn-code-document-editor__error" role="alert">
          {stageError}
        </p>
      )}
      <div className="cn-code-document-actions">
        <button
          type="submit"
          className="cn-btn cn-btn--sm cn-code-document-actions__stage"
          disabled={!activeDirty || staging || disabled || !stage}
        >
          <ClipboardList size={15} aria-hidden />{' '}
          {staging ? 'Staging…' : 'Stage for review'}
        </button>
        <button
          type="button"
          className="cn-btn cn-btn--ghost cn-btn--sm cn-code-document-actions__discard"
          onClick={() => discard?.(path)}
          disabled={staging || disabled || !discard}
        >
          <X size={15} aria-hidden /> Discard edits
        </button>
      </div>
    </form>
  );
}
