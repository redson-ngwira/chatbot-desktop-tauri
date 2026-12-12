import { useState } from 'react';
import { splitThoughtLabel } from './messageListModel.ts';
import './toolCall.css';

/**
 * "Thought · 7s" / "Thought briefly" header above an assistant reply,
 * as in the Cursor screenshots: plain muted text with a small "›" at
 * the right edge when it expands, body starting collapsed.
 */
export default function ThoughtRow({ label, body }: { label: string; body?: string }) {
  const [open, setOpen] = useState(false);
  const { verb, rest } = splitThoughtLabel(label);
  const head = (
    <>
      <span className="cm-thought-verb">{verb}</span>
      {rest ? <span className="cm-thought-rest">{/^\d/.test(rest) ? ' · ' : ' '}{rest}</span> : null}
    </>
  );
  if (!body) {
    return (
      <div className="cm-thought">
        <span>{head}</span>
      </div>
    );
  }
  return (
    <div className="cm-thought">
      <button
        type="button"
        className="cm-thought-btn"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{head}</span>
        <span className="cm-thought-arrow" data-open={open || undefined} aria-hidden="true">›</span>
      </button>
      {open ? <div className="cm-thought-body">{body}</div> : null}
    </div>
  );
}
