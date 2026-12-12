import './browserCard.css';

/**
 * Bottom-of-thread browser artifact card (screenshots 02_06_12+):
 * page thumbnail tile, title + address, and a black "Open Browser"
 * pill. The thumbnail is a static sketch — no live preview claimed.
 */
export default function BrowserCard({
  title,
  url,
  selector,
  onOpenBrowser,
}: {
  title: string;
  url: string;
  /** Annotate element summary (e.g. `div#rso`) when the card came from a pick. */
  selector?: string;
  /** Opens the Browser pane at this card's url; absent = disabled with honest title. */
  onOpenBrowser?: (url?: string) => void;
}) {
  return (
    <div className="cm-browser-card" aria-label={`Browser: ${title}`}>
      <div className="cm-browser-thumb" aria-hidden="true">
        <span className="cm-browser-thumb-bar" />
        <span className="cm-browser-thumb-row">
          <span className="cm-browser-thumb-chip" />
          <span className="cm-browser-thumb-chip cm-browser-thumb-chip--teal" />
          <span className="cm-browser-thumb-chip" />
        </span>
        <span className="cm-browser-thumb-line" />
        <span className="cm-browser-thumb-line cm-browser-thumb-line--short" />
      </div>
      <div className="cm-browser-meta">
        <div className="cm-browser-title">{title}</div>
        {/* Cursor shows host:port only (127.0.0.1:8000), no scheme. */}
        <div className="cm-browser-url">{url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</div>
        {selector ? <div className="cm-browser-selector" title={selector}>{selector}</div> : null}
      </div>
      <button
        type="button"
        className="cm-browser-open"
        onClick={() => onOpenBrowser?.(url)}
        disabled={!onOpenBrowser}
        title={onOpenBrowser ? undefined : 'Browser pane is not wired yet'}
      >
        Open Browser
      </button>
    </div>
  );
}
