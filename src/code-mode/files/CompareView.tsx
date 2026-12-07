// Compare two marked files (F-24). Presentation only: the review
// journal is the restore truth (F-16), and any hunk diff is the
// single review derivation passed in as `diffSummary` — this view
// never derives hunks itself. With a derivation for both text
// sides it labels the pair before/after; otherwise it is honest
// labelled side-by-side reading with no diff claimed. Document
// pairs with per-page text route to F-21's semantic diff (after
// M-16/B-CAT); until then a document pair says so instead of
// faking a bytewise diff (F-21/B14).

import type { DocumentContent } from '../bridge/shapes/project.ts';
import { DocumentView, type DerivedTextPart } from './DocumentView.tsx';
import './files.css';

export interface CompareSide {
  path: string;
  document?: DocumentContent | null;
  text?: string | null;
  derivedText?: readonly DerivedTextPart[];
}

export interface CompareViewProps {
  /** Marked file A (the `before` side). */
  a: CompareSide;
  /** Marked file B (the `after` side). */
  b: CompareSide;
  /** Review-folder hunk derivation summary, when both sides are readable text. */
  diffSummary?: string | null;
  onClose?(): void;
}

function isDocumentPath(path: string): boolean {
  return /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp)$/i.test(path);
}

function sideLabel(side: CompareSide, letter: 'A' | 'B'): string {
  return `${letter}: ${side.path}`;
}

export function CompareView(props: CompareViewProps) {
  const { a, b } = props;
  const bothDocuments = isDocumentPath(a.path) && isDocumentPath(b.path);
  const hasDerivation = props.diffSummary != null && props.diffSummary !== '';
  const documentNote = bothDocuments
    ? 'Document pair: a semantic per-page diff (F-21) applies once per-page text exists for both files. Showing labelled reading only — no bytewise diff is claimed.'
    : null;

  return (
    <section className="cm-compare" aria-label={`Compare ${a.path} and ${b.path}`}>
      <div className="cm-files-toolbar">
        <span className="cm-files-path" title={`${a.path} → ${b.path}`}>
          Compare: {a.path} ↔ {b.path}
        </span>
        <span className="cm-files-spacer" />
        {props.onClose !== undefined ? (
          <button type="button" className="cm-files-btn" onClick={props.onClose}>Close compare</button>
        ) : null}
      </div>
      {documentNote !== null ? (
        <p className="cm-files-note" role="status">{documentNote}</p>
      ) : hasDerivation ? (
        <p className="cm-files-note" role="status">
          Review hunk derivation (journal is the restore truth): {props.diffSummary}
        </p>
      ) : (
        <p className="cm-files-note" role="status">
          Labelled reading of both files — no diff is claimed for this pair.
        </p>
      )}
      <div className="cm-compare-panes">
        <div className="cm-compare-pane">
          <h4 className="cm-compare-head">{sideLabel(a, 'A')}</h4>
          <DocumentView path={a.path} document={a.document ?? null} text={a.text ?? null}
            derivedText={a.derivedText} />
        </div>
        <div className="cm-compare-pane">
          <h4 className="cm-compare-head">{sideLabel(b, 'B')}</h4>
          <DocumentView path={b.path} document={b.document ?? null} text={b.text ?? null}
            derivedText={b.derivedText} />
        </div>
      </div>
    </section>
  );
}
