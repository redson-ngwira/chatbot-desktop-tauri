import { useCallback, useEffect, useRef, useState } from 'react';
import { readDocument, readFile, stageDocument } from '../../bridge/api';

export interface CodeDocumentDraft {
  original: string;
  content: string;
}

/**
 * Loaded document for the active tab. Mirrors the old loaded shape
 * consumed by the Files pane: exactly one of `text` (full editable
 * document), `excerpt` (line-targeted read-only fallback) or `error`
 * is set once the load settles.
 */
export interface LoadedCodeDocument {
  root: string;
  path: string;
  text?: string;
  excerpt?: string;
  error?: string;
  /** 1-based line the load was targeted at, when supplied. */
  line?: number;
}

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

function toDisplayString(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Document load plus per-file edit drafts for the active tab.
 *
 * Mirrors the old `useCodeDocuments` returned surface:
 * `{ document, draft, edit, setContent, discard, stage, staging,
 * stageError, reload, isDirty, dirtyPaths }`.
 *
 * - Loads `document` via the bridge `readDocument`. When that fails and a
 *   target `line` was supplied (search hit), falls back to a line-aware
 *   `readFile` excerpt window around the line (6 lines before, 16 lines
 *   total — same window as the old WIP); if the excerpt also fails, the
 *   primary error is surfaced on `document.error`.
 * - Drafts are held per root so edits survive tab switches but never
 *   leak across projects; `isDirty`/`dirtyPaths` compare the draft
 *   content against the newline-normalized original.
 * - `stage()` writes dirty drafts back through the bridge
 *   `stageDocument`, converting LF back to CRLF when the original file
 *   was uniformly CRLF. On success the draft is discarded and
 *   `onStaged` fires; on failure `stageError` carries the message for
 *   the active path.
 */
export function useCodeDocumentsNext(
  root: string,
  path: string,
  onStaged: () => void,
  line?: number,
) {
  const [loaded, setLoaded] = useState<LoadedCodeDocument | undefined>(undefined);
  const [drafts, setDrafts] = useState<{ root: string; values: Record<string, CodeDocumentDraft> }>({
    root: '',
    values: {},
  });
  const [revision, setRevision] = useState(0);
  const [staging, setStaging] = useState(false);
  const [stageFailure, setStageFailure] = useState<
    { root: string; path: string; message: string } | undefined
  >(undefined);
  const stageInFlight = useRef(false);

  const reload = useCallback(() => setRevision((value) => value + 1), []);

  const document =
    loaded?.root === root && loaded.path === path && loaded.line === line ? loaded : undefined;
  const edits = drafts.root === root ? drafts.values : {};
  const draft = Object.hasOwn(edits, path) ? edits[path] : undefined;

  useEffect(() => {
    if (!root || !path) return;
    let live = true;
    void readDocument(path)
      .then((text) => {
        if (live) setLoaded({ root, path, text, line });
      })
      .catch(async (error: unknown) => {
        if (!live) return;
        if (line !== undefined) {
          try {
            const excerpt = await readFile(path, Math.max(1, line - 6), 16);
            if (live) setLoaded({ root, path, excerpt, line });
            return;
          } catch {
            // Preserve the primary file error if a line excerpt is unavailable.
          }
        }
        if (live) setLoaded({ root, path, error: toDisplayString(error), line });
      });
    return () => {
      live = false;
    };
  }, [root, path, revision, line]);

  const edit = useCallback(() => {
    if (document?.text === undefined || draft) return;
    const original = document.text;
    setDrafts((current) => ({
      root,
      values: {
        ...(current.root === root ? current.values : {}),
        [path]: { original, content: normalizeNewlines(original) },
      },
    }));
  }, [document, draft, root, path]);

  const setContent = useCallback(
    (content: string) => {
      if (!draft) return;
      setDrafts((current) => {
        if (current.root !== root) return current;
        const currentDraft = current.values[path];
        if (!currentDraft) return current;
        return { root, values: { ...current.values, [path]: { ...currentDraft, content } } };
      });
    },
    [draft, root, path],
  );

  const discard = useCallback(
    (file: string) => {
      setDrafts((current) => {
        if (current.root !== root) return current;
        const values = { ...current.values };
        delete values[file];
        return { root, values };
      });
      setStageFailure(undefined);
    },
    [root],
  );

  const isDirty = useCallback(
    (file: string) => {
      const value = Object.hasOwn(edits, file) ? edits[file] : undefined;
      return !!value && value.content !== normalizeNewlines(value.original);
    },
    [edits],
  );

  const stage = useCallback(async () => {
    if (!draft || !isDirty(path) || stageInFlight.current) return;
    stageInFlight.current = true;
    setStaging(true);
    setStageFailure(undefined);
    try {
      const usesCrLf =
        draft.original.includes('\r\n') && !draft.original.replace(/\r\n/g, '').includes('\n');
      const content = usesCrLf ? draft.content.replace(/\n/g, '\r\n') : draft.content;
      await stageDocument({ path, original: draft.original, content });
      discard(path);
      onStaged();
    } catch (error) {
      setStageFailure({ root, path, message: toDisplayString(error) });
    } finally {
      stageInFlight.current = false;
      setStaging(false);
    }
  }, [discard, draft, isDirty, onStaged, path, root]);

  return {
    document,
    draft,
    edit,
    setContent,
    discard,
    stage,
    staging,
    stageError: stageFailure?.root === root && stageFailure.path === path ? stageFailure.message : '',
    reload,
    isDirty,
    dirtyPaths: Object.keys(edits).filter(isDirty),
  };
}
