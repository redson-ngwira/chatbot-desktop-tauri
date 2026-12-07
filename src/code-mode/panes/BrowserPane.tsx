import { useState } from 'react';
import { Globe, Lock, RotateCw } from 'lucide-react';
import { BROWSER_URL } from './fixtures.ts';
import './panes.css';

export interface BrowserPaneProps {
  initialUrl?: string;
}

/** URL pill + reload over a calm placeholder viewport (no fake web content). */
export function BrowserPane({ initialUrl = BROWSER_URL }: BrowserPaneProps) {
  const [url, setUrl] = useState(initialUrl);
  const [draft, setDraft] = useState(initialUrl);
  const [reloads, setReloads] = useState(0);
  const [spinning, setSpinning] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setUrl(draft.trim());
  };

  const reload = () => {
    setReloads((n) => n + 1);
    setSpinning(true);
    window.setTimeout(() => setSpinning(false), 700);
  };

  return (
    <div className="rp" aria-label="Browser preview">
      <div className="rp-browser-bar">
        <form className="rp-url-pill" onSubmit={submit} role="search">
          <Lock aria-hidden />
          <input
            className="rp-url-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Address"
            autoComplete="off"
            spellCheck={false}
          />
        </form>
        <button
          type="button" className="rp-icon-btn" aria-label="Reload" title="Reload"
          onClick={reload}
        >
          <RotateCw aria-hidden className={spinning ? 'rp-spin' : undefined} />
        </button>
      </div>

      <div className="rp-empty" key={reloads} aria-label="Browser viewport">
        <Globe aria-hidden />
        <span>Browser preview</span>
        <span>{url || 'Enter an address above'}</span>
      </div>
    </div>
  );
}
