// Read-only viewer (F-05/F-13/F-14; F-19/F-20 seams). Highlighted
// lines (languageGrammars, plain fallback); missing/binary/oversized
// are honest named states (F-13). Proposed/original toggle only
// when review `ChangeView` exists (F-05). Derived-text provenance
// beside the original (F-14). PDF pages only via the host-supplied
// shared-seam slot (F-19) — never a second previewer here.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DocumentContent } from '../bridge/shapes/project.ts';
import type { ChangeView } from '../bridge/shapes/proposal.ts';
import { highlightText, languageForPath } from './languageGrammars.ts';
import { selectionScopeText } from './stageModel.ts';
import './files.css';

/** F-14 derived-text part (multimodal manifest fields, M-28). */
export interface DerivedTextPart {
  filename: string;
  method: string;
  pageRange?: string;
  truncation?: string;
  revision?: string | number;
  layer?: string;
  text: string;
}

export interface SelectionScope {
  path: string;
  startLine: number;
  endLine: number;
  text: string;
  scopeText: string;
}

export interface DocumentViewProps {
  path: string;
  /** Bridge `code_read_document` result; drives honest states. */
  document?: DocumentContent | null;
  /** Direct text (tests, compare panes); ignored when `document` given. */
  text?: string | null;
  derivedText?: readonly DerivedTextPart[];
  /** Requested line (F-04 auto-reveal); 1-based. */
  goToLine?: number | null;
  /** Citation seam (F-20): line/page to highlight; label carries folio disambiguation. */
  highlightLine?: number | null;
  citationLabel?: string;
  /** Review proposal for the proposed/original toggle (F-05). */
  proposed?: ChangeView | null;
  /** F-19 shared-seam PDF page surface (filmstrip/selection owned there). */
  pdfSurface?: ReactNode;
  loading?: boolean;
  error?: string | null;
  onOpenExternally?(path: string): void;
  /** Ask-about-selection (text layer here; page/bbox via the F-19 surface). */
  onAskAboutSelection?(scope: SelectionScope): void;
}

function isPdf(path: string): boolean {
  return /\.pdf$/i.test(path);
}

export function DocumentView(props: DocumentViewProps) {
  const { path } = props;
  const [mode, setMode] = useState<'original' | 'proposed'>('original');
  const [lineInput, setLineInput] = useState('');
  const [jumpLine, setJumpLine] = useState<number | null>(props.goToLine ?? null);
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (props.goToLine != null) setJumpLine(props.goToLine);
  }, [props.goToLine]);

  const doc = props.document ?? null;
  const proposed = props.proposed ?? null;
  const text = useMemo(() => {
    if (proposed !== null && mode === 'proposed') return proposed.after ?? '';
    if (proposed !== null && mode === 'original') return proposed.before ?? '';
    if (doc !== null) return doc.text;
    return props.text ?? null;
  }, [doc, mode, proposed, props.text]);

  const activeLine = props.highlightLine ?? jumpLine;
  useEffect(() => {
    if (activeLine === null || text === null) return;
    const row = rootRef.current?.querySelector<HTMLElement>(`[data-line="${activeLine}"]`);
    row?.scrollIntoView({ block: 'center' });
  }, [activeLine, text]);

  const language = languageForPath(path);
  const lines = useMemo(() => (text === null ? [] : text.split('\n')), [text]);
  const lineHtml = useMemo(
    () => lines.map((line) => highlightText(line, language)),
    [lines, language],
  );

  const noticeFor = (role: 'alert' | 'status', body: ReactNode, remedy?: ReactNode) => (
    <div className="cm-files-state" role={role}>
      <p>{body}</p>
      {remedy}
    </div>
  );

  let body: ReactNode;
  if (props.loading === true) {
    body = noticeFor('status', <>Loading {path}…</>);
  } else if (props.error != null && props.error !== '') {
    body = noticeFor('alert', <>{props.error} Open it from the tree or quick-open — excluded and credential paths are fenced by the host and never shown as text.</>);
  } else if (doc !== null && doc.missing) {
    body = noticeFor('alert', <><strong>{path}</strong> was not found in the project. It may have moved, or it is excluded by the host fence.</>, (
      <OpenExternalButton path={path} onOpenExternally={props.onOpenExternally} />));
  } else if (isPdf(path) && props.pdfSurface !== undefined) {
    body = <div className="cm-files-pdf-surface">{props.pdfSurface}</div>;
  } else if (doc !== null && doc.binary) {
    body = isPdf(path)
      ? noticeFor('status', <><strong>{path}</strong> is a PDF. Pages render in the shared document viewer; any extracted text is shown below. <OpenExternalButton path={path} onOpenExternally={props.onOpenExternally} inline /></>)
      : noticeFor('status', <><strong>{path}</strong> is binary or generated — there is no text view for it here. <OpenExternalButton path={path} onOpenExternally={props.onOpenExternally} inline /></>);
  } else if (doc !== null && doc.oversized) {
    body = noticeFor('status', <><strong>{path}</strong> is {doc.sizeBytes != null ? `${doc.sizeBytes.toLocaleString()} bytes` : 'larger than the viewer limit'} — over the 64 KiB read limit, so no text is loaded. Narrow the file or open it externally. <OpenExternalButton path={path} onOpenExternally={props.onOpenExternally} inline /></>);
  } else if (text === null) {
    body = noticeFor('status', <>No content loaded for {path}.</>);
  } else {
    body = (
      <div className="cm-doc-scroll" ref={rootRef}>
        <div className="cm-doc-lines" role="table" aria-label={`Content of ${path}`}>
          {lines.map((line, i) => {
            const n = i + 1;
            const html = lineHtml[i] ?? null;
            return (
              <div key={n} className={`cm-doc-row${n === activeLine ? ' cm-doc-row--active' : ''}`}
                role="row" data-line={n} aria-current={n === activeLine ? 'true' : undefined}>
                <span className="cm-doc-gutter" role="cell">{n}</span>
                {html !== null ? (
                  <code className={`hljs cm-doc-code language-${language ?? ''}`} role="cell"
                    dangerouslySetInnerHTML={{ __html: html === '' ? ' ' : html }} />
                ) : (
                  <code className="cm-doc-code" role="cell">{line === '' ? ' ' : line}</code>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const captureSelection = () => {
    const sel = window.getSelection();
    if (sel === null || sel.isCollapsed || text === null) { setSelection(null); return; }
    const anchor = sel.anchorNode;
    if (anchor === null || rootRef.current === null || !rootRef.current.contains(anchor)) {
      setSelection(null); return;
    }
    // Map DOM offsets back through line rows.
    const rowOf = (node: Node | null): number => {
      let el: HTMLElement | null = node instanceof HTMLElement ? node : node?.parentElement ?? null;
      while (el !== null && !el.hasAttribute('data-line')) el = el.parentElement;
      return el === null ? -1 : Number(el.getAttribute('data-line')) - 1;
    };
    const lineStart = (lineIdx: number) =>
      lines.slice(0, lineIdx).reduce((acc, l) => acc + l.length + 1, 0);
    const aLine = rowOf(sel.anchorNode); const fLine = rowOf(sel.focusNode);
    if (aLine < 0 || fLine < 0) { setSelection(null); return; }
    const aOff = lineStart(aLine) + (sel.anchorOffset ?? 0);
    const fOff = lineStart(fLine) + (sel.focusOffset ?? 0);
    setSelection({ start: Math.min(aOff, fOff), end: Math.max(aOff, fOff) });
  };

  const askScope = selection !== null && text !== null
    ? selectionScopeText(path, text, selection.start, selection.end)
    : null;

  const submitGoToLine = (event: React.FormEvent) => {
    event.preventDefault();
    const n = Number.parseInt(lineInput, 10);
    if (Number.isFinite(n) && n >= 1) setJumpLine(n);
  };

  return (
    <section className="cm-doc" aria-label={`Document ${path}`} data-binding-context="editor">
      <div className="cm-files-toolbar">
        <span className="cm-files-path" title={path}>{path}</span>
        {proposed !== null ? (
          <span className="cm-files-seg" role="group" aria-label="Version">
            <button type="button" className={`cm-files-btn${mode === 'original' ? ' cm-files-btn--active' : ''}`}
              aria-pressed={mode === 'original'} onClick={() => setMode('original')}>Original</button>
            <button type="button" className={`cm-files-btn${mode === 'proposed' ? ' cm-files-btn--active' : ''}`}
              aria-pressed={mode === 'proposed'} onClick={() => setMode('proposed')}>Proposed</button>
          </span>
        ) : null}
        {text !== null ? (
          <form className="cm-files-goto" onSubmit={submitGoToLine}>
            <label className="cm-files-sr" htmlFor={`cm-goto-${path}`}>Go to line</label>
            <input id={`cm-goto-${path}`} inputMode="numeric" placeholder="Line"
              value={lineInput} onChange={(e) => setLineInput(e.target.value)} />
            <button type="submit" className="cm-files-btn">Go</button>
          </form>
        ) : null}
      </div>
      {props.citationLabel !== undefined && props.citationLabel !== '' ? (
        <p className="cm-files-citation" role="status">{props.citationLabel}</p>
      ) : null}
      {mode === 'proposed' && proposed !== null && proposed.after === null ? (
        <p className="cm-files-note" role="status">Proposed side deletes this file.</p>
      ) : null}
      {mode === 'original' && proposed !== null && proposed.before === null ? (
        <p className="cm-files-note" role="status">No original on disk — this proposal creates the file.</p>
      ) : null}
      <div onMouseUp={captureSelection} onKeyUp={captureSelection}>{body}</div>
      {askScope !== null && props.onAskAboutSelection !== undefined ? (
        <div className="cm-files-selection-bar">
          <span>{askScope.startLine === askScope.endLine
            ? `Selected line ${askScope.startLine}`
            : `Selected lines ${askScope.startLine}–${askScope.endLine}`}</span>
          <button type="button" className="cm-files-btn cm-files-btn--primary"
            onClick={() => props.onAskAboutSelection?.(askScope)}>Ask about selection</button>
        </div>
      ) : null}
      {props.derivedText !== undefined && props.derivedText.length > 0 ? (
        <div className="cm-files-derived" aria-label="Derived text">
          <h4>Derived text</h4>
          {props.derivedText.map((part, i) => (
            <article key={`${part.filename}-${i}`} className="cm-files-derived-part">
              <p className="cm-files-derived-head">
                <strong>{part.filename}</strong>
                <span> · {part.method}</span>
                {part.pageRange !== undefined ? <span> · {part.pageRange}</span> : null}
                {part.truncation !== undefined ? <span> · {part.truncation}</span> : null}
                {part.revision !== undefined ? <span> · rev {part.revision}</span> : null}
                {part.layer !== undefined ? <span> · {part.layer}</span> : null}
              </p>
              <pre className="cm-files-derived-text">{part.text}</pre>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function OpenExternalButton(props: { path: string; onOpenExternally?: (p: string) => void; inline?: boolean }) {
  if (props.onOpenExternally === undefined) return null;
  return (
    <button type="button" className="cm-files-btn" onClick={() => props.onOpenExternally?.(props.path)}>
      Open externally
    </button>
  );
}
