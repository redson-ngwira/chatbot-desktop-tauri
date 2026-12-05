import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

interface Draft {
  original: string;
  content: string;
}

interface LoadedDocument {
  root: string;
  path: string;
  text?: string;
  error?: string;
  excerpt?: string;
  line?: number;
}

function editorText(text: string) {
  return text.replace(/\r\n?/g, '\n');
}

export function useCodeDocuments(root: string, path: string, onStaged: () => void, line?: number) {
  const [loaded, setLoaded] = useState<LoadedDocument>();
  const [drafts, setDrafts] = useState<{ root: string; values: Record<string, Draft> }>({
    root: '',
    values: {},
  });
  const [revision, setRevision] = useState(0);
  const [staging, setStaging] = useState(false);
  const [stageError, setStageError] = useState<{ root: string; path: string; message: string }>();
  const stageInFlight = useRef(false);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const document = loaded?.root === root && loaded.path === path && loaded.line === line ? loaded : undefined;
  const edits = drafts.root === root ? drafts.values : {};
  const draft = Object.hasOwn(edits, path) ? edits[path] : undefined;

  useEffect(() => {
    if (!root || !path) return;
    let current = true;
    void invoke<string>('code_read_document', { path })
      .then((text) => {
        if (current) setLoaded({ root, path, text, line });
      })
      .catch(async (error: unknown) => {
        if (!current) return;
        if (line !== undefined) {
          try {
            const excerpt = await invoke<string>('code_read_file', { path, startLine: Math.max(1, line - 6), lineCount: 16 });
            if (current) setLoaded({ root, path, excerpt, line });
            return;
          } catch {
            // Preserve the primary file error if a line excerpt is unavailable.
          }
        }
        if (current) setLoaded({ root, path, error: String(error), line });
      });
    return () => {
      current = false;
    };
  }, [root, path, revision, line]);

  function edit() {
    if (document?.text === undefined || draft) return;
    const original = document.text;
    setDrafts({ root, values: { ...edits, [path]: { original, content: editorText(original) } } });
  }

  function setContent(content: string) {
    if (!draft) return;
    setDrafts({ root, values: { ...edits, [path]: { ...draft, content } } });
  }

  function discard(file: string) {
    setDrafts((current) => {
      if (current.root !== root) return current;
      const values = { ...current.values };
      delete values[file];
      return { root, values };
    });
    setStageError(undefined);
  }

  function isDirty(file: string) {
    const value = Object.hasOwn(edits, file) ? edits[file] : undefined;
    return !!value && value.content !== editorText(value.original);
  }

  async function stage() {
    if (!draft || !isDirty(path) || stageInFlight.current) return;
    stageInFlight.current = true;
    setStaging(true);
    setStageError(undefined);
    try {
      const usesCrLf =
        draft.original.includes('\r\n') && !draft.original.replace(/\r\n/g, '').includes('\n');
      const content = usesCrLf ? draft.content.replace(/\n/g, '\r\n') : draft.content;
      await invoke('code_stage_document', { path, original: draft.original, content });
      discard(path);
      onStaged();
    } catch (error) {
      setStageError({ root, path, message: String(error) });
    } finally {
      stageInFlight.current = false;
      setStaging(false);
    }
  }

  return {
    document,
    draft,
    edit,
    setContent,
    discard,
    stage,
    staging,
    stageError: stageError?.root === root && stageError.path === path ? stageError.message : '',
    reload,
    isDirty,
    dirtyPaths: Object.keys(edits).filter(isDirty),
  };
}
