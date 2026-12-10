// Stage-bounds emitter for the embedded browser child webview:
// measures the pane stage element (ResizeObserver + window resize,
// rAF-throttled) and forwards logical-px bounds to the preview
// hook, which dedupes before invoking. Inactive (another view,
// annotate screenshot, or pre-submit) parks the child hidden.
import { useEffect, useRef } from 'react';
import { boundsForStage } from './browserPreview.ts';
import type { PaneBounds } from '../bridge/shapes/preview.ts';
import type { FitMode } from './browserModel.ts';

export function usePaneBounds(
  emit: (bounds: PaneBounds) => void,
  active: boolean,
  fitMode: FitMode,
) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const emitRef = useRef(emit);
  const activeRef = useRef(active);
  const fitRef = useRef(fitMode);
  emitRef.current = emit;
  activeRef.current = active;
  fitRef.current = fitMode;

  // Park the child hidden whenever the stage deactivates (annotate
  // screenshot shows instead; unmount closes via the preview hook).
  useEffect(() => {
    if (!active) emitRef.current({ x: 0, y: 0, width: 0, height: 0, visible: false });
  }, [active]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        emitRef.current(boundsForStage(
          { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
          activeRef.current,
          fitRef.current,
        ));
      });
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(measure)
      : null;
    observer?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [active, fitMode]);

  return stageRef;
}
