import { Palette } from 'lucide-react';
import './panes.css';
import './panes-extra.css';

/**
 * Canvas pane placeholder (rail item in screenshots 00_43_24+).
 * Shared canvases are not wired in this preview, so the pane says so
 * plainly instead of rendering fake content.
 */
export function CanvasPane() {
  return (
    <div className="rp" aria-label="Canvas">
      <div className="rp-empty">
        <Palette aria-hidden="true" />
        <span className="rp-canvas-title">Canvas</span>
        <span className="rp-canvas-sub">Shared canvases aren’t available in this preview.</span>
      </div>
    </div>
  );
}
