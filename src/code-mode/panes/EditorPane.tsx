import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, ChevronRight, FileCode2, MoreHorizontal,
  PanelRight, Plus, Search,
} from 'lucide-react';
import type { EditorLine, SelectionRef, Tok } from './paneModel.ts';
import { selectionRefFromLines, selectionShortcuts } from './paneModel.ts';
import { EDITOR_CRUMBS, EDITOR_LINES, MARKDOWN_PROPERTIES } from './fixtures.ts';
import './panes.css';

export interface EditorPaneProps {
  crumbs?: string[];
  lines?: EditorLine[];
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

interface PillState {
  ref: SelectionRef;
  left: number;
  top: number;
}

function lineNoOf(node: Node | null): number | null {
  const el = node?.nodeType === 1 ? (node as Element) : node?.parentElement;
  const lineEl = el?.closest?.('[data-line-no]');
  if (!lineEl) return null;
  const no = Number.parseInt(lineEl.getAttribute('data-line-no') ?? '', 10);
  return Number.isFinite(no) ? no : null;
}

/**
 * Breadcrumb + numbered code pane; diff mode adds +/- signs and washes.
 * Selecting code lines floats the Cursor pill ("Add to Chat ⌘L" /
 * "Add to Side Chat", screenshot 23_54_22); ⌘L adds the range to the
 * main composer as a reference chip through the callbacks above.
 */
export function EditorPane({
  crumbs = EDITOR_CRUMBS,
  lines = EDITOR_LINES,
  diff = false,
  selectedNo,
  properties,
  onAddToChat,
  onAddToSideChat,
}: EditorPaneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<PillState | null>(null);
  const shortcuts = selectionShortcuts(
    typeof navigator === 'undefined' ? '' : navigator.platform || navigator.userAgent,
  );
  const fileName = crumbs[crumbs.length - 1] ?? 'file';

  useEffect(() => {
    const update = () => {
      const root = rootRef.current;
      const sel = window.getSelection();
      if (!root || !sel || sel.isCollapsed || sel.rangeCount === 0) {
        setPill(null);
        return;
      }
      const range = sel.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) {
        setPill(null);
        return;
      }
      const from = lineNoOf(range.startContainer);
      const to = lineNoOf(range.endContainer);
      if (from === null || to === null) {
        setPill(null);
        return;
      }
      const ref = selectionRefFromLines(fileName, [from, to]);
      if (!ref) {
        setPill(null);
        return;
      }
      const rootRect = root.getBoundingClientRect();
      const rect = range.getBoundingClientRect();
      const left = Math.min(
        Math.max(8, rect.left - rootRect.left),
        Math.max(8, rootRect.width - 210),
      );
      let top = rect.bottom - rootRect.top + 8;
      if (top > rootRect.height - 44) top = Math.max(8, rect.top - rootRect.top - 44);
      setPill({ ref, left, top });
    };
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [fileName]);

  const clearSelection = () => {
    window.getSelection()?.removeAllRanges();
    setPill(null);
  };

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
        <button
          type="button" className="rp-icon-btn" aria-label="More editor actions"
          title="More editor actions aren't available in this preview" disabled
        >
          <MoreHorizontal aria-hidden />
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

      {lines.length === 0 ? (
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
        <div
          className="rp-sel-pill"
          style={{ left: pill.left, top: pill.top }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {onAddToChat ? (
            <button
              type="button"
              className="rp-sel-btn"
              onClick={() => { onAddToChat(pill.ref); clearSelection(); }}
            >
              Add to Chat
              {shortcuts.addToChat.map((k) => (
                <span key={k} className="rp-sel-kbd">{k}</span>
              ))}
            </button>
          ) : null}
          {onAddToChat && onAddToSideChat ? <span className="rp-sel-div" aria-hidden /> : null}
          {onAddToSideChat ? (
            <button
              type="button"
              className="rp-sel-btn"
              onClick={() => { onAddToSideChat(pill.ref); clearSelection(); }}
            >
              Add to Side Chat
              {shortcuts.addToSideChat.map((k) => (
                <span key={k} className="rp-sel-kbd">{k}</span>
              ))}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export { MARKDOWN_PROPERTIES };
