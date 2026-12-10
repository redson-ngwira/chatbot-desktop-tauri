import './canvasCard.css';

/**
 * Bottom-of-thread canvas artifact card (screenshots 01_17_36 /
 * 01_17_52): thumbnail tile, title + `.canvas.tsx` file, and a black
 * "Open Canvas" pill. Matches Cursor docs ("a card appears at the
 * end of the response. Click it to open"). The thumbnail is a tiny
 * inline SVG chart sketch — no live preview is claimed.
 */
export default function CanvasCard({
  title,
  file,
  onOpenCanvas,
}: {
  title: string;
  file: string;
  /** Opens this card's file in the Canvas/Editor pane; absent = disabled. */
  onOpenCanvas?: (file?: string) => void;
}) {
  return (
    <div className="cm-canvas-wrap">
      <div className="cm-canvas-card" aria-label={`Canvas: ${title}`}>
      <div className="cm-canvas-thumb" aria-hidden>
        <svg viewBox="0 0 64 44" width="64" height="44" role="presentation">
          <rect x="6" y="26" width="7" height="12" rx="1" fill="#7fb3d5" />
          <rect x="17" y="20" width="7" height="18" rx="1" fill="#f4a259" />
          <rect x="28" y="28" width="7" height="10" rx="1" fill="#7fb3d5" />
          <rect x="39" y="16" width="7" height="22" rx="1" fill="#f4a259" />
          <polyline
            points="6,18 20,12 34,16 48,8 58,12"
            fill="none"
            stroke="#1a9e54"
            strokeWidth="1.6"
          />
          <circle cx="48" cy="8" r="2" fill="#1a9e54" />
          <circle cx="58" cy="12" r="2" fill="#7fb3d5" />
        </svg>
      </div>
      <div className="cm-canvas-meta">
        <div className="cm-canvas-title">{title}</div>
        <div className="cm-canvas-file">{file}</div>
      </div>
      <button
        type="button"
        className="cm-canvas-open"
        onClick={() => onOpenCanvas?.(file)}
        disabled={!onOpenCanvas}
        title={onOpenCanvas ? undefined : 'Canvas pane is not wired yet'}
      >
        Open Canvas
      </button>
      </div>
      <span className="cm-canvas-chip">Canvas</span>
    </div>
  );
}
