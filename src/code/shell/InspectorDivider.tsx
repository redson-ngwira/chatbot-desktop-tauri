import { useRef } from 'react';
import { MAX_INSPECTOR, MIN_INSPECTOR } from './workspaceLayout';

export default function InspectorDivider({ width, onResize }: { width: number; onResize: (width: number) => void }) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  return (
    <div className="code-inspector-divider" role="separator" tabIndex={0}
      aria-label="Resize project inspector" aria-orientation="vertical" aria-controls="code-project-inspector"
      aria-valuemin={MIN_INSPECTOR} aria-valuemax={MAX_INSPECTOR} aria-valuenow={width}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        drag.current = { x: event.clientX, width: event.currentTarget.parentElement?.querySelector('.code-right')?.clientWidth ?? width };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (drag.current) onResize(drag.current.width + drag.current.x - event.clientX);
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 64 : 16;
        const targets: Record<string, number> = {
          ArrowLeft: width + step, ArrowRight: width - step, Home: MIN_INSPECTOR, End: MAX_INSPECTOR,
        };
        if (!(event.key in targets)) return;
        event.preventDefault();
        onResize(targets[event.key]);
      }}
    />
  );
}
