// Find-in-file bar for EditorPane (split out for the size ratchet).
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';

export function EditorFindBar({ query, onQuery, status, onStep, onClose }: {
  query: string;
  onQuery(value: string): void;
  status: string;
  onStep(direction: 1 | -1): void;
  onClose(): void;
}) {
  const hasMatches = status !== '' && status !== 'No matches';
  return (
    <div
      role="search" aria-label="Find in file"
      style={{
        display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0,
        padding: '6px 10px', borderBottom: '1px solid var(--border, #e8e8e8)',
      }}
    >
      <Search size={13} aria-hidden />
      <input
        autoFocus value={query} aria-label="Find in file" placeholder="Find in file…"
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); onStep(e.shiftKey ? -1 : 1); }
          if (e.key === 'Escape') { e.preventDefault(); onClose(); }
        }}
        style={{
          flex: 1, minWidth: 0, background: 'transparent', border: 0, outline: 'none',
          font: 'inherit', fontSize: 12.5, color: 'var(--text, #252525)',
        }}
      />
      <span role="status" style={{ fontSize: 12, color: 'var(--muted, #555555)', whiteSpace: 'nowrap' }}>
        {status}
      </span>
      <button type="button" className="rp-icon-btn" aria-label="Previous match"
        disabled={!hasMatches} onClick={() => onStep(-1)}>
        <ChevronUp aria-hidden />
      </button>
      <button type="button" className="rp-icon-btn" aria-label="Next match"
        disabled={!hasMatches} onClick={() => onStep(1)}>
        <ChevronDown aria-hidden />
      </button>
      <button type="button" className="rp-icon-btn" aria-label="Close find" onClick={onClose}>
        <X aria-hidden />
      </button>
    </div>
  );
}
