import { useEffect, useRef, useState } from 'react';
import type { SelectionRef } from './paneModel.ts';
import { selectionPillPlacement, selectionShortcuts } from './paneModel.ts';
import './panes.css';

export interface SelectionPillState {
  ref: SelectionRef;
  left: number;
  top: number;
}

export interface SelectionInfo { file?: string; line: number }

/** Line/file at a selection endpoint, from `data-line-no` ancestors. */
export function selectionInfoOf(node: Node | null): SelectionInfo | null {
  const el = node?.nodeType === 1 ? (node as Element) : node?.parentElement;
  const lineEl = el?.closest?.('[data-line-no]');
  if (!lineEl) return null;
  const line = Number.parseInt(lineEl.getAttribute('data-line-no') ?? '', 10);
  if (!Number.isFinite(line)) return null;
  return { file: lineEl.getAttribute('data-file') ?? undefined, line };
}

/**
 * Track the DOM selection inside `rootRef`, turning its endpoints into a
 * SelectionRef via `resolveRef`. The pill floats above the selection
 * (flipping below near the top), matching the Cursor captures.
 */
export function useSelectionPill(
  rootRef: React.RefObject<HTMLElement | null>,
  resolveRef: (start: SelectionInfo, end: SelectionInfo) => SelectionRef | null,
): { pill: SelectionPillState | null; clearSelection: () => void } {
  const [pill, setPill] = useState<SelectionPillState | null>(null);
  const resolveRefRef = useRef(resolveRef);
  resolveRefRef.current = resolveRef;

  useEffect(() => {
    const update = () => {
      const root = rootRef.current;
      const sel = window.getSelection();
      if (!root || !sel || sel.isCollapsed || sel.rangeCount === 0) { setPill(null); return; }
      const range = sel.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) { setPill(null); return; }
      const start = selectionInfoOf(range.startContainer);
      const end = selectionInfoOf(range.endContainer);
      if (!start || !end) { setPill(null); return; }
      const ref = resolveRefRef.current(start, end);
      if (!ref) { setPill(null); return; }
      const rootRect = root.getBoundingClientRect();
      const rect = range.getBoundingClientRect();
      const { left, top } = selectionPillPlacement(
        { left: rect.left - rootRect.left, top: rect.top - rootRect.top, bottom: rect.bottom - rootRect.top },
        { width: rootRect.width, height: rootRect.height },
      );
      setPill({ ref, left, top });
    };
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [rootRef]);

  const clearSelection = () => {
    window.getSelection()?.removeAllRanges();
    setPill(null);
  };
  return { pill, clearSelection };
}

export { SELECTION_REF_MIME, parseSelectionRefDrag } from './paneModel.ts';
import { SELECTION_REF_MIME } from './paneModel.ts';

export function isSelectionRefDrag(data: DataTransfer): boolean {
  return Array.from(data.types).includes(SELECTION_REF_MIME);
}

/** Stamp a drag event with the selection ref (+ plain-text fallback). */
export function setSelectionRefDrag(event: React.DragEvent, ref: SelectionRef): void {
  event.dataTransfer.setData(SELECTION_REF_MIME, JSON.stringify(ref));
  event.dataTransfer.setData('text/plain', `${ref.file} L${ref.startLine}-${ref.endLine}`);
  event.dataTransfer.effectAllowed = 'copy';
}

export interface SelectionPillProps {
  pill: SelectionPillState;
  onAddToChat?: (ref: SelectionRef) => void;
  onAddToSideChat?: (ref: SelectionRef) => void;
  onPick?: (ref: SelectionRef, side: 'chat' | 'sidechat') => void;
}

/** "Add to Chat ⌘L/Ctrl+L | Add to Side Chat" floating pill. */
export function SelectionPill({ pill, onAddToChat, onAddToSideChat, onPick }: SelectionPillProps) {
  const shortcuts = selectionShortcuts(
    typeof navigator === 'undefined' ? '' : navigator.platform || navigator.userAgent,
  );
  const pick = (side: 'chat' | 'sidechat') => {
    if (side === 'chat') onAddToChat?.(pill.ref); else onAddToSideChat?.(pill.ref);
    onPick?.(pill.ref, side);
  };
  return (
    <div className="rp-sel-pill" style={{ left: pill.left, top: pill.top }}
      onMouseDown={(e) => e.preventDefault()}>
      {onAddToChat ? (
        <button type="button" className="rp-sel-btn" onClick={() => pick('chat')}>
          Add to Chat
          {shortcuts.addToChat.map((k) => <span key={k} className="rp-sel-kbd">{k}</span>)}
        </button>
      ) : null}
      {onAddToChat && onAddToSideChat ? <span className="rp-sel-div" aria-hidden /> : null}
      {onAddToSideChat ? (
        <button type="button" className="rp-sel-btn" onClick={() => pick('sidechat')}>
          Add to Side Chat
          {shortcuts.addToSideChat.map((k) => <span key={k} className="rp-sel-kbd">{k}</span>)}
        </button>
      ) : null}
    </div>
  );
}
