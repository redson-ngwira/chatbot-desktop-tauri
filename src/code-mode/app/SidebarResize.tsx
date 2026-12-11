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
