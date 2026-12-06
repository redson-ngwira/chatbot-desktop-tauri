import { useRef } from 'react';

export const MIN_INSPECTOR_WIDTH = 320;
export const MAX_INSPECTOR_WIDTH = 760;
export const DEFAULT_INSPECTOR_WIDTH = 460;

/** Aliases matching the old shell's constant names. */
export const MIN_INSPECTOR = MIN_INSPECTOR_WIDTH;
export const MAX_INSPECTOR = MAX_INSPECTOR_WIDTH;

export function clampInspectorWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_INSPECTOR_WIDTH;
  return Math.max(MIN_INSPECTOR_WIDTH, Math.min(MAX_INSPECTOR_WIDTH, Math.round(width)));
}

export interface InspectorDividerProps {
  /** Current inspector width in px (clamped to 320..760 before use). */
  width: number;
  /** Called with the clamped new width while dragging or on arrow keys. */
  onResize: (width: number) => void;
  /** Id of the inspector region this divider controls (aria-controls). */
  controlsId?: string;
}

/**
 * Vertical resize handle between the conversation and the inspector.
 * Pointer drag (mouse/touch) and keyboard (arrows/Home/End, Shift = larger
 * step) both report a clamped width through `onResize`; this component owns
 * no layout state, so the parent's `width` prop is the drag origin.
 */
export default function InspectorDivider({ width, onResize, controlsId = 'cn-code-inspector' }: InspectorDividerProps) {
  const value = clampInspectorWidth(width);
  const drag = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null);

  return (
    <div
      className="cn-inspector-divider"
      role="separator"
      tabIndex={0}
      aria-label="Resize project inspector"
      aria-orientation="vertical"
      aria-controls={controlsId}
      aria-valuemin={MIN_INSPECTOR_WIDTH}
      aria-valuemax={MAX_INSPECTOR_WIDTH}
      aria-valuenow={value}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        drag.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: value };
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Pointer capture unavailable (e.g. synthetic events); move/up
          // handlers on the element still receive the drag.
        }
      }}
      onPointerMove={(event) => {
        if (drag.current && drag.current.pointerId === event.pointerId) {
          onResize(clampInspectorWidth(drag.current.startWidth + drag.current.startX - event.clientX));
        }
      }}
      onPointerUp={(event) => {
        if (drag.current?.pointerId === event.pointerId) drag.current = null;
      }}
      onPointerCancel={() => { drag.current = null; }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 64 : 16;
        let next: number | undefined;
        switch (event.key) {
          case 'ArrowLeft':
            next = value + step;
            break;
          case 'ArrowRight':
            next = value - step;
            break;
          case 'PageUp':
            next = value + 64;
            break;
          case 'PageDown':
            next = value - 64;
            break;
          case 'Home':
            next = MIN_INSPECTOR_WIDTH;
            break;
          case 'End':
            next = MAX_INSPECTOR_WIDTH;
            break;
          default:
            return;
        }
        event.preventDefault();
        onResize(clampInspectorWidth(next));
      }}
    />
  );
}
