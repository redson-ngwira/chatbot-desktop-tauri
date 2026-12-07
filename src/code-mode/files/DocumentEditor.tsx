// Staging editor (F-06/F-07/F-16; F-22 editor half). Explicit Stage
// is the only write gesture — no autosave to disk (F-16). Staging
// goes through the injected stage seam: the composition root wires
// the session coordinator (stage_document prepare→decide→execute)
// when its run context allows, and the default seam is the frozen
// `code_stage_document` bridge port the spec pins (F-06). Either
// way this component never invokes a command directly and never
// writes files. Dirty buffers survive tab/pane switches: per-path
// buffers are cached in-component and reported via `onDirtyChange`
// (the tab model promotes a preview on edit, F-03); close guards
// live in stageModel/OpenTabs. Selection → composer (F-22) fires
// the host callback and returns focus to the editor; the chord id
// itself is keyboard-owned (15b), this folder owns the gesture.

import { useEffect, useMemo, useRef, useState } from 'react';
import { codeStageDocument } from '../bridge/ports/proposals.ts';
import type { StageResult } from '../bridge/shapes/proposal.ts';
import {
  applyStageSuccess, decideStage, deriveConflict, deriveEditorState,
  selectionScopeText, type ConflictInfo,
} from './stageModel.ts';
import type { SelectionScope } from './DocumentView.tsx';
import './files.css';

export interface StageDocumentRequest {
  account: string;
  root: string;
  /** Caller-minted journal edit id for this staging attempt. */
  id: string;
  path: string;
  after: string;
}

export type StageDocumentFn = (req: StageDocumentRequest) => Promise<StageResult>;

export const defaultStageDocument: StageDocumentFn = (req) => codeStageDocument(req);

/** Editor stage gesture (primary+S); chord id owned by the keyboard table (F-22). */
export const EDITOR_STAGE_CHORD_LABEL = 'Ctrl+S';

export interface DocumentEditorProps {
  path: string;
  /** Text as loaded from disk (≤64 KiB host-side); also the dirty baseline. */
  text: string;
  account?: string;
  root?: string;
  /** Journal edit id; defaults to a path-derived stable id. */
  editId?: string;
  /** injected coordinator/bridge stage seam (default: bridge port). */
  onStage?: StageDocumentFn;
  /** Journalled `before` to check for conflict on open (F-07). */
  stagedBefore?: string | null;
  /** Current disk text when reopening a staged file (conflict check). */
  diskText?: string | null;
  readOnly?: boolean;
  /** Requested line (F-04); caret moves there when it changes. */
  goToLine?: number | null;
  onDirtyChange?(path: string, dirty: boolean): void;
  onStageResult?(path: string, result: StageResult): void;
  /** Reload-from-disk action after a conflict notice (F-07). */
  onReload?(path: string): void;
  /** Selection → composer scope (F-22); focus returns to the editor. */
  onSelectionToComposer?(scope: SelectionScope): void;
  stageChordLabel?: string;
}

interface PathBuffer { text: string; baseline: string }

export function DocumentEditor(props: DocumentEditorProps) {
  const { path } = props;
  const buffersRef = useRef(new Map<string, PathBuffer>());
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [text, setText] = useState(props.text);
  const [baseline, setBaseline] = useState(props.text);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeKind, setNoticeKind] = useState<'status' | 'alert'>('status');
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
  const [staged, setStaged] = useState(false);
  const [busy, setBusy] = useState(false);

  // Per-path buffer preservation: switching the edited path saves
  // the outgoing buffer and restores (or seeds) the incoming one —
  // switch-pane preservation without unmount tricks (F-08).
  const currentPathRef = useRef(path);
  useEffect(() => {
    if (currentPathRef.current === path) {
      // Same path, fresh load: adopt only when not dirty.
      setText((cur) => (cur === baseline ? props.text : cur));
      setBaseline((base) => (base === text ? props.text : base));
      return;
    }
    buffersRef.current.set(currentPathRef.current, { text, baseline });
    currentPathRef.current = path;
    const cached = buffersRef.current.get(path);
    if (cached !== undefined) {
      setText(cached.text); setBaseline(cached.baseline);
    } else {
      setText(props.text); setBaseline(props.text);
    }
    setStaged(false); setNotice(null); setSelection(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const derived = useMemo(() => deriveEditorState(baseline, text), [baseline, text]);
  const conflict: ConflictInfo | null = useMemo(() => {
    if (props.diskText == null || props.stagedBefore === undefined) return null;
    return deriveConflict(props.stagedBefore, props.diskText);
  }, [props.diskText, props.stagedBefore]);

  useEffect(() => {
    props.onDirtyChange?.(path, derived.dirty);
    // onDirtyChange identity is host-owned; fire on value changes only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [derived.dirty, path]);

  useEffect(() => {
    if (props.goToLine == null) return;
    const el = textareaRef.current;
    if (el === null) return;
    const lines = text.split('\n');
    const target = Math.min(Math.max(1, props.goToLine), lines.length);
    let offset = 0;
    for (let i = 0; i < target - 1; i += 1) offset += (lines[i]?.length ?? 0) + 1;
    el.focus({ preventScroll: true });
    try { el.setSelectionRange(offset, offset); } catch { /* replaced node */ }
    el.scrollTop = Math.max(0, (target - 1) * 20 - el.clientHeight / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.goToLine]);

  const stageFn = props.onStage ?? defaultStageDocument;
  const canStage = props.readOnly !== true && props.account !== undefined &&
    props.root !== undefined;
  const stageChordLabel = props.stageChordLabel ?? EDITOR_STAGE_CHORD_LABEL;

  const doStage = async () => {
    const decision = decideStage(baseline, text);
    if (!decision.allowed) {
      setNotice(decision.message);
      setNoticeKind('alert');
      return;
    }
    if (!canStage) {
      setNotice('Staging is unavailable here: no project host is wired for this editor.');
      setNoticeKind('alert');
      return;
    }
    setBusy(true);
    try {
      const result = await stageFn({
        account: props.account as string,
        root: props.root as string,
        id: props.editId ?? `files-editor:${path}`,
        path,
        after: text,
      });
      const next = applyStageSuccess({ text, baseline, stagedText: null }, text);
      setBaseline(next.baseline);
      buffersRef.current.set(path, { text: next.text, baseline: next.baseline });
      setStaged(true);
      setNotice(`Staged (${result.outcome}) — the file on disk is unchanged until you apply it in Review.`);
      setNoticeKind('status');
      props.onStageResult?.(path, result);
    } catch (error) {
      setNotice(error instanceof Error && error.message !== ''
        ? `Staging failed: ${error.message}`
        : 'Staging failed. Your edits are preserved in this tab.');
      setNoticeKind('alert');
    } finally {
      setBusy(false);
    }
  };

  const onTextChange = (value: string) => {
    setText(value);
    setStaged(false);
    if (noticeKind === 'alert') setNotice(null);
  };

  const trackSelection = () => {
    const el = textareaRef.current;
    if (el === null) { setSelection(null); return; }
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    setSelection(end > start ? { start, end } : null);
  };

  const sendSelection = () => {
    if (selection === null || props.onSelectionToComposer === undefined) return;
    const scope = selectionScopeText(path, text, selection.start, selection.end);
    if (scope === null) return;
    props.onSelectionToComposer(scope);
    // F-22 focus-return to the editor after the handoff.
    textareaRef.current?.focus({ preventScroll: true });
  };

  const reloadFromDisk = () => {
    const disk = props.diskText as string;
    setText(disk); setBaseline(disk); setStaged(false);
    buffersRef.current.set(path, { text: disk, baseline: disk });
    setNotice('Reloaded from disk. The staged proposal still lives in Review — discard or forget it there.');
    setNoticeKind('status');
    props.onReload?.(path);
  };

  return (
    <section className="cm-editor" aria-label={`Editor ${path}`} data-binding-context="editor"
      data-editor-stage-chord={stageChordLabel}>
      <div className="cm-files-toolbar">
        <span className="cm-files-path" title={path}>{path}</span>
        {derived.dirty ? <span className="cm-files-dirty" aria-label="Unsaved changes">● unsaved</span> : null}
        {staged && !derived.dirty ? <span className="cm-files-staged">staged</span> : null}
        <span className={`cm-files-bytes${derived.overLimit ? ' cm-files-bytes--over' : ''}`}
          role={derived.overLimit ? 'alert' : undefined}>
          {derived.bytes.toLocaleString()} / {derived.limitBytes.toLocaleString()} bytes
        </span>
        <span className="cm-files-spacer" />
        {selection !== null && props.onSelectionToComposer !== undefined ? (
          <button type="button" className="cm-files-btn" onClick={sendSelection}>
            Send selection to composer
          </button>
        ) : null}
        <button type="button" className="cm-files-btn cm-files-btn--primary"
          disabled={busy || props.readOnly === true || !derived.dirty}
          title={canStage ? `Stage this edit (${stageChordLabel})` : 'Staging unavailable: no project host wired'}
          onClick={() => void doStage()}>
          Stage
        </button>
      </div>
      {conflict !== null ? (
        <div className="cm-files-conflict" role="alert">
          <p>
            This file changed on disk after the proposal was staged, so the staged
            “before” no longer matches. Reload the disk version here, or resolve the
            proposal in Review (Discard/Forget). No diff is recomputed as the proposal.
          </p>
          <button type="button" className="cm-files-btn" onClick={reloadFromDisk}>Reload from disk</button>
        </div>
      ) : null}
      {notice !== null ? <p className="cm-files-editor-notice" role={noticeKind}>{notice}</p> : null}
      {derived.overLimit ? (
        <p className="cm-files-editor-notice" role="alert">
          Over the 64 KiB editor limit — staging is refused whole; no partial stage occurs.
        </p>
      ) : null}
      <label className="cm-files-sr" htmlFor={`cm-editor-${path}`}>Edit {path}</label>
      <textarea id={`cm-editor-${path}`} ref={textareaRef} className="cm-editor-area"
        value={text} readOnly={props.readOnly === true} spellCheck={false}
        aria-label={`Edit ${path}`}
        onChange={(e) => onTextChange(e.target.value)}
        onSelect={trackSelection}
        onKeyUp={trackSelection}
        onClick={trackSelection}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.currentTarget.blur();
            return;
          }
          if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 's' || e.key === 'S')) {
            e.preventDefault();
            void doStage();
          }
        }} />
      <p className="cm-files-note">
        Stage is the only write ({stageChordLabel}); nothing reaches disk until the
        proposal is applied in Review.
      </p>
    </section>
  );
}
