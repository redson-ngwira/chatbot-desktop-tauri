import { useRef } from 'react';
import {
  ArrowLeft, ArrowRight, ChevronRight, FileCode2, MoreHorizontal,
  PanelRight, Plus, Search,
} from 'lucide-react';
import type { EditorLine, SelectionRef, Tok } from './paneModel.ts';
import { selectionRefFromLines } from './paneModel.ts';
import { SelectionPill, useSelectionPill } from './selectionPill.tsx';
import { EDITOR_CRUMBS, EDITOR_LINES, MARKDOWN_PROPERTIES } from './fixtures.ts';
import { useProjectFile } from './projectScope.ts';
import './panes.css';

export interface EditorPaneProps {
  crumbs?: string[];
  lines?: EditorLine[];
  /**
   * Project-relative file selection (e.g. from FilesPane). Inside
   * Tauri it is read live via `code_read_file`; an explicit `lines`
   * prop always wins, and with no selection (or outside Tauri) the
   * fixture lines render unchanged.
   */
  filePath?: string;
  /** Show +/- gutter signs (diff mode). */
  diff?: boolean;
  selectedNo?: number;
  /** Markdown front-matter style properties block (screenshot 22_55_47). */
  properties?: { name: string; description: string }[];
  /** Editor selection handed to the main chat composer (⌘L / "Add to Chat"). */
  onAddToChat?: (ref: SelectionRef) => void;
  /** Editor selection handed to a side chat ("Add to Side Chat"). */
  onAddToSideChat?: (ref: SelectionRef) => void;
}

function renderToks(toks: Tok[]) {
  return toks.map((tok, i) => (
    <span key={i} className={tok.c ? `rp-tok-${tok.c}` : undefined}>{tok.text}</span>
  ));
}

/**
 * Breadcrumb + numbered code pane; diff mode adds +/- signs and washes.
 * Selecting code lines floats the Cursor pill ("Add to Chat ⌘L" /
 * "Add to Side Chat", screenshot 23_54_22); ⌘L adds the range to the
 * main composer as a reference chip through the callbacks above.
 * With a file selection (`filePath`, else crumbs joined as a path)
 * inside Tauri, the selected file's real lines render here; explicit
 * `lines`, no selection, and non-Tauri all keep the fixture lines.
 */
export function EditorPane({
  crumbs: crumbsProp,
  lines: linesProp,
  filePath,
  diff = false,
  selectedNo,
  properties,
  onAddToChat,
  onAddToSideChat,
}: EditorPaneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const selectionPath = filePath || (crumbsProp ? crumbsProp.join('/') : undefined) || undefined;
  const liveFile = useProjectFile(linesProp ? null : selectionPath ?? null);
  const crumbs = crumbsProp
    ?? (filePath && liveFile.status !== 'fixture' ? filePath.split('/') : EDITOR_CRUMBS);
  const liveLines = liveFile.status === 'ready' && liveFile.path === selectionPath
    ? liveFile.lines
    : undefined;
  const lines = linesProp ?? liveLines ?? EDITOR_LINES;
  const liveMismatch = selectionPath !== undefined
    && liveFile.status !== 'fixture' && liveFile.path !== selectionPath;
  const showLiveStatus = !linesProp && (liveMismatch
    || ((liveFile.status === 'loading' || liveFile.status === 'error')
      && liveFile.path === selectionPath));
  const liveStatusText = liveFile.status === 'error' && liveFile.path === selectionPath
    ? liveFile.error
    : 'Loading file…';
  const fileName = crumbs[crumbs.length - 1] ?? 'file';
  const { pill, clearSelection } = useSelectionPill(rootRef, (start, end) =>
    selectionRefFromLines(fileName, [start.line, end.line]));

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey) || !pill) return;
    const key = e.key.toLowerCase();
    if (key === 'l') {
      e.preventDefault();
      onAddToChat?.(pill.ref);
      clearSelection();
    } else if (e.shiftKey && key === 's') {
      e.preventDefault();
      onAddToSideChat?.(pill.ref);
      clearSelection();
    }
  };

  return (
    <div
      className="rp"
      aria-label="Editor"
      ref={rootRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
    >
      <div className="rp-crumbs" aria-label="Breadcrumb">
        <button
          type="button" className="rp-icon-btn" aria-label="Editor back"
          title="Editor history isn't available in this preview" disabled
        >
          <ArrowLeft aria-hidden />
        </button>
        <button
          type="button" className="rp-icon-btn" aria-label="Editor forward"
          title="Editor history isn't available in this preview" disabled
        >
          <ArrowRight aria-hidden />
        </button>
        {crumbs.map((c, i) => (
          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            {i > 0 && <ChevronRight aria-hidden />}
            <span className={i === crumbs.length - 1 ? 'rp-crumb-last' : undefined}>{c}</span>
          </span>
        ))}
        <span className="rp-crumbs-spacer" />
        <button
          type="button" className="rp-icon-btn" aria-label="More editor actions"
          title="More editor actions aren't available in this preview" disabled
        >
          <MoreHorizontal aria-hidden />
        </button>
        <button
          type="button" className="rp-icon-btn" aria-label="Search in file"
          title="Search in file isn't available in this preview" disabled
        >
          <Search aria-hidden />
        </button>
        <button
          type="button" className="rp-icon-btn" aria-label="Toggle secondary sidebar"
          title="Secondary sidebar isn't available in this preview" disabled
        >
          <PanelRight aria-hidden />
        </button>
      </div>

      {properties && properties.length > 0 && (
        <div className="rp-props" aria-label="Properties">
          <div className="rp-props-title">Properties</div>
          {properties.map((p) => (
            <div className="rp-prop-row" key={p.name}>
              <span className="rp-prop-key">{p.name}</span>
              <span>{p.description}</span>
            </div>
          ))}
          <button type="button" className="rp-prop-add">
            <Plus aria-hidden style={{ width: 12, height: 12, verticalAlign: -2 }} /> Add property
          </button>
        </div>
      )}

      {showLiveStatus ? (
        <div className="rp-empty">
          <FileCode2 aria-hidden />
          <span>{liveStatusText}</span>
        </div>
      ) : lines.length === 0 ? (
        <div className="rp-empty">
          <FileCode2 aria-hidden />
          <span>No file open</span>
        </div>
      ) : (
        <div className="rp-code-scroll">
          <div className="rp-code" role="presentation">
            {lines.map((line, i) => (
              <div
                key={`${line.no}-${i}`}
                data-line-no={line.no}
                className={`rp-line${line.no === selectedNo ? ' is-selected' : ''}${
                  diff && line.kind === 'add' ? ' is-add' : diff && line.kind === 'del' ? ' is-del' : ''
                }`}
              >
                <span className="rp-gutter">{line.no}</span>
                {diff && <span className="rp-sign">{line.sign || ' '}</span>}
                <span>{renderToks(line.toks)}{line.toks.length === 0 ? ' ' : null}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {pill && (onAddToChat || onAddToSideChat) ? (
        <SelectionPill pill={pill} onAddToChat={onAddToChat} onAddToSideChat={onAddToSideChat}
          onPick={() => clearSelection()} />
      ) : null}
    </div>
  );
}

export { MARKDOWN_PROPERTIES };
