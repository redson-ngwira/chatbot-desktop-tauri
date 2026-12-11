import { useEffect, useState } from 'react';
import './sidebarResize.css';

const KEY = 'redchats.agent.sidebar-width';
const MIN = 180;
const MAX = 420;
const clamp = (width: number) => Math.max(MIN, Math.min(MAX, width));

export function useSidebarWidth() {
  const [width, setWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(KEY));
      return saved > 0 ? clamp(saved) : 264;
    } catch { return 264; }
  });
  useEffect(() => {
    try { localStorage.setItem(KEY, String(width)); } catch { /* storage unavailable */ }
  }, [width]);
  return { width, setWidth: (value: number) => setWidth(clamp(value)) };
}

const PANE_KEY = 'redchats.agent.pane-split-width';
const PANE_MIN = 440;
const PANE_MAX = 1600;
const clampPane = (width: number) => Math.max(PANE_MIN, Math.min(PANE_MAX, width));

/** Chat-column width for the chat/pane split; null = CSS fractions. */
export function usePaneSplitWidth() {
  const [width, setWidthState] = useState<number | null>(() => {
    try {
      const saved = Number(localStorage.getItem(PANE_KEY));
      // Stale tiny widths from the first resizer version (min 340)
      // crushed the chat column; treat them as "automatic".
      return saved >= PANE_MIN ? clampPane(saved) : null;
    } catch { return null; }
  });
  const setWidth = (value: number | null) => {
    const next = value === null ? null : clampPane(value);
    setWidthState(next);
    try {
      if (next === null) localStorage.removeItem(PANE_KEY);
      else localStorage.setItem(PANE_KEY, String(next));
    } catch { /* storage unavailable */ }
  };
  return { width, setWidth };
}

/** Drag divider between the chat column and the right pane. */
export function PaneSplitResize({ width, setWidth }: {
  width: number | null;
  setWidth: (width: number | null) => void;
}) {
  return <div className="cm-pane-resize" role="separator" tabIndex={0} aria-label="Resize chat and pane"
    title="Drag to resize chat and pane · double-click to reset"
    aria-orientation="vertical" aria-valuemin={PANE_MIN} aria-valuemax={PANE_MAX}
    aria-valuenow={width ?? 0} aria-valuetext={width === null ? 'Automatic split' : `${width}px`}
    onPointerDown={(event) => {
      if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const left = event.currentTarget.parentElement?.getBoundingClientRect().left ?? 0;
      setWidth(event.clientX - left);
    }}
    onDoubleClick={() => setWidth(null)}
    onKeyDown={(event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const base = width ?? event.currentTarget.parentElement?.getBoundingClientRect().width ?? 900;
      setWidth((base / 2) + (event.key === 'ArrowRight' ? 16 : -16));
    }} />;
}

export function SidebarResize({ width, setWidth }: { width: number; setWidth: (width: number) => void }) {
  return <div className="cm-sidebar-resize" role="separator" tabIndex={0} aria-label="Resize sessions sidebar"
    aria-orientation="vertical" aria-valuemin={MIN} aria-valuemax={MAX} aria-valuenow={width}
    onPointerDown={(event) => {
      if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const left = event.currentTarget.parentElement?.getBoundingClientRect().left ?? 0;
      setWidth(event.clientX - left);
    }}
    onKeyDown={(event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      setWidth(width + (event.key === 'ArrowRight' ? 16 : -16));
    }} />;
}
