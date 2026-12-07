// Keyboard-operable resize divider for the inspector edge (S-03, S-20).
// Geometry/keyboard math is the pure layer in RegionLayout.ts
// (widthAfterDividerKey / dragWidthAt); this file is only the DOM edge:
// pointer capture with a frozen drag-start width, and abandon-on-cancel
// (pointercancel / lostpointercapture) with no partial delta applied.
// The inspector is right of the divider, so moving the divider right
// narrows it: ArrowLeft widens, ArrowRight narrows, Shift steps coarse.

import { useRef } from 'react';
import {
  dragWidthAt, widthAfterDividerKey, LAYOUT_WIDTH_MAX, LAYOUT_WIDTH_MIN,
} from './RegionLayout.ts';

export interface RegionDividerProps {
  /** Current inspector width in px (the committed stored preference). */
  width: number;
  /** Commit a new width (store clamps; shell never writes derived state). */
  onCommit(width: number): void;
  /** Live-drag preview width, or null when the drag ends/cancels. */
  onPreview?(width: number | null): void;
  /** Accessible name; the resize hint is appended (S-03). */
  ariaLabel?: string;
}

const HINT =
  'ArrowLeft widens the inspector, ArrowRight narrows it, ' +
  'Shift for larger steps, Home for minimum width, End for maximum width.';

interface DragStart {
  pointerId: number;
  startX: number;
  startWidth: number;
}

export function RegionDivider(props: RegionDividerProps) {
  const { width, onCommit, onPreview } = props;
  const dragRef = useRef<DragStart | null>(null);
  const label = `${props.ariaLabel ?? 'Resize inspector'}. ${HINT}`;

  const onKeyDown = (event: React.KeyboardEvent) => {
    const next = widthAfterDividerKey(width, event.key, event.shiftKey);
    if (next === null) return;
    event.preventDefault();
    onCommit(next);
  };

  const abandonDrag = () => {
    if (dragRef.current === null) return;
    dragRef.current = null; // drag-start width stands; nothing committed
    onPreview?.(null);
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: width };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* untestable edge */ }
    event.preventDefault();
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    onPreview?.(dragWidthAt(drag.startWidth, drag.startX, event.clientX));
  };

  const onPointerUp = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    onPreview?.(null);
    onCommit(dragWidthAt(drag.startWidth, drag.startX, event.clientX));
  };

  return (
    <div
      className="cm-divider"
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={LAYOUT_WIDTH_MIN}
      aria-valuemax={LAYOUT_WIDTH_MAX}
      aria-valuenow={Math.round(width)}
      aria-valuetext={`${Math.round(width)} pixels`}
      title={label}
      tabIndex={0}
      data-shell-divider="inspector"
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={abandonDrag}
      onLostPointerCapture={abandonDrag}
    />
  );
}
