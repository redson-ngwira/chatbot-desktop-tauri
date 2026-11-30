import { useEffect, useRef, useState } from 'react';
import { Globe, Lock, Plus, RotateCw, X } from 'lucide-react';

export default function BrowserPane() {
  const [address, setAddress] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focus = () => input.current?.focus();
    window.addEventListener('redchats:focus-address-bar', focus);
    return () => window.removeEventListener('redchats:focus-address-bar', focus);
  }, []);

  return (
    <div className="code-browser-pane">
      <div className="code-browser-tabs">
        <span className="code-browser-tab">
          <Globe size={13} /> New tab <X size={12} />
        </span>
        <button aria-label="New browser tab" disabled>
          <Plus size={14} />
        </button>
      </div>
      <div className="code-browser-toolbar">
        <button disabled aria-label="Back">←</button>
        <button disabled aria-label="Forward">→</button>
        <button disabled aria-label="Reload"><RotateCw size={14} /></button>
        <label>
          <Lock size={13} />
          <input
            ref={input}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="Search or enter a URL"
            aria-label="Address bar"
            disabled
          />
        </label>
      </div>
      <div className="code-browser-body">
        <div className="code-pane-empty">
          <Globe size={32} strokeWidth={1.4} />
          <strong>Browser</strong>
          <p>Embedded browser tabs are awaiting host webview wiring.</p>
        </div>
      </div>
    </div>
  );
}
