// Capped unified rendering of the pure hunk model (R-01). Hunks
// render through the files-viewer highlighting pipeline
// (`languageGrammars`) — no second highlighter in this folder.
// Intraline emphasis drops first when the budget trips; hunks
// remain. Rendering is line-capped UI-side only: stored
// before/after text is never truncated (undo depends on it).
//
// This module is the single hunk-derivation surface (X-17): files
// and artifacts import `deriveHunks`/`summarizeHunks` from here.

import { useId, useMemo, useState } from 'react';
import { highlightText, languageForPath } from '../files/languageGrammars.ts';
import {
  capHunksForRender, deriveHunks, type Hunk, type HunkLine,
} from './hunkModel.ts';
import './review.css';

export {
  capHunksForRender, deriveHunks, summarizeHunks, splitLines,
  HUNK_RENDER_LINE_CAP, DEFAULT_CONTEXT_LINES,
} from './hunkModel.ts';
export type {
  CappedHunks, DeriveHunksOptions, Hunk, HunkDerivation, HunkLine, HunkLineKind,
} from './hunkModel.ts';

export interface HunkCommentRequest {
  path: string | null;
  hunkIndex: number;
  newLineNo: number | null;
  text: string;
}

export interface HunkDiffProps {
  /** Journalled before text (null = create). Never mutated or truncated. */
  before: string | null;
  /** Journalled after text (null = delete). */
  after: string | null;
  /** Path for highlighting, labels, and hunk-comment scope. */
  path?: string;
  /** Render line cap (default 500, B1). Derivation stays whole. */
  maxLines?: number;
  emphasis?: boolean;
  /** Queue a hunk comment as a follow-up task message (R-12). */
  onAddHunkComment?(request: HunkCommentRequest): void;
  /** Shown (controls disabled) when the comment seam is not wired. */
  commentDisabledReason?: string;
}

function renderLineText(line: HunkLine, language: string | null) {
  if (line.text === '') return ' ';
  if (line.emphasis !== undefined) {
    const { start, end } = line.emphasis;
    return (
      <>
        {line.text.slice(0, start)}
        <mark className="cm-review-emph">{line.text.slice(start, end)}</mark>
        {line.text.slice(end)}
      </>
    );
  }
  const html = highlightText(line.text, language);
  if (html !== null && html !== '') {
    return <span dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return line.text;
}

function HunkCommentForm(props: {
  idPrefix: string;
  path: string | null;
  hunk: Hunk;
  onAddHunkComment?: (request: HunkCommentRequest) => void;
  commentDisabledReason?: string;
}) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  if (props.onAddHunkComment === undefined && props.commentDisabledReason === undefined) return null;
  const disabled = props.onAddHunkComment === undefined;
  const inputId = `${props.idPrefix}-hunk-${props.hunk.index}`;
  const submit = () => {
    const trimmed = text.trim();
    if (trimmed === '' || disabled) return;
    props.onAddHunkComment?.({
      path: props.path, hunkIndex: props.hunk.index,
      newLineNo: props.hunk.newStart, text: trimmed,
    });
    setText('');
    setSent(true);
  };
  return (
    <div className="cm-review-hunk-comment">
      <label className="cm-review-sr" htmlFor={inputId}>
        Feedback on hunk {props.hunk.index + 1}
      </label>
      <input id={inputId} type="text"
        placeholder="Feedback to the agent on this hunk…"
        value={text} disabled={disabled}
        onChange={(e) => { setText(e.target.value); setSent(false); }}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
      <button type="button" className="cm-review-btn" disabled={disabled || text.trim() === ''}
        title={disabled ? props.commentDisabledReason : 'Queue this as a follow-up message (not a journal record)'}
        onClick={submit}>
        Queue feedback
      </button>
      {disabled && props.commentDisabledReason !== undefined ? (
        <span className="cm-review-note">{props.commentDisabledReason}</span>
      ) : null}
      {sent ? <span role="status">Queued as follow-up feedback — no journal record added.</span> : null}
    </div>
  );
}

export function HunkDiff(props: HunkDiffProps) {
  const uid = useId().replace(/[^a-z0-9]/gi, '');
  const language = props.path !== undefined ? languageForPath(props.path) : null;
  const derivation = useMemo(
    () => deriveHunks(props.before, props.after, { emphasis: props.emphasis }),
    [props.before, props.after, props.emphasis],
  );
  const capped = useMemo(
    () => capHunksForRender(derivation.hunks, props.maxLines),
    [derivation.hunks, props.maxLines],
  );

  if (derivation.binary) {
    return (
      <p className="cm-review-note" role="status">
        Binary content{props.path !== undefined ? ` (${props.path})` : ''} — no text diff is rendered for it.
      </p>
    );
  }
  if (derivation.empty) {
    return <p className="cm-review-note" role="status">No line changes.</p>;
  }

  const pathLabel = props.path ?? 'file';
  return (
    <div className="cm-review-hunks" aria-label={`Diff for ${pathLabel}`}>
      {derivation.malformed ? (
        <p className="cm-review-note" role="status">
          Generic whole-file diff — the stored texts could not be line-derived, but they are unchanged for undo.
        </p>
      ) : null}
      {derivation.emphasisDropped ? (
        <p className="cm-review-note" role="status">
          Changed-span emphasis is off for this large diff; hunks are shown without it.
        </p>
      ) : null}
      {capped.hunks.map((hunk) => (
        <div key={hunk.index} className="cm-review-hunk">
          <div className="cm-review-hunk-head">
            {`@@ -${hunk.oldStart},${hunk.oldCount} +${hunk.newStart},${hunk.newCount} @@`}
          </div>
          <div className="cm-review-hunk-lines" role="table" aria-label={`${pathLabel} hunk ${hunk.index + 1}`}>
            {hunk.lines.map((line, i) => (
              <div key={`${hunk.index}-${i}`}
                className={`cm-review-line cm-review-line--${line.kind}`} role="row">
                <span className="cm-review-gutter" role="cell">
                  {line.oldLineNo ?? ''} {line.newLineNo ?? ''}
                </span>
                <span className="cm-review-sign" role="cell" aria-hidden="true">
                  {line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ' '}
                </span>
                <code className="cm-review-code" role="cell">{renderLineText(line, language)}</code>
              </div>
            ))}
          </div>
          <HunkCommentForm idPrefix={`cm-hunk-comment-${uid}`} path={props.path ?? null} hunk={hunk}
            onAddHunkComment={props.onAddHunkComment}
            commentDisabledReason={props.commentDisabledReason} />
        </div>
      ))}
      {capped.capped ? (
        <p className="cm-review-note" role="status">
          Showing {capped.renderedLines.toLocaleString()} of the diff lines
          {' '}({capped.droppedLines.toLocaleString()} more not rendered
          {capped.droppedHunks > 0 ? ` across ${capped.droppedHunks} hunk${capped.droppedHunks === 1 ? '' : 's'}` : ''}).
          Stored text is unchanged — undo still restores the full file byte-exactly.
        </p>
      ) : null}
    </div>
  );
}
