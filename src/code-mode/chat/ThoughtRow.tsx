import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { splitThoughtLabel } from './messageListModel.ts';
import './toolCall.css';

/**
 * "Thought briefly" / "Thought 2s" header above an assistant reply.
 * Two-tone per UI-SPEC: the verb word renders muted, the
 * duration/qualifier lighter. When the reply carries a thought
 * body (reasoning text shown greyed under the header in the
 * screenshots), the header toggles it; the body starts collapsed
 * like Cursor's "Thought 1s" rows.
 */
export default function ThoughtRow({ label, body }: { label: string; body?: string }) {
  const [open, setOpen] = useState(false);
  const { verb, rest } = splitThoughtLabel(label);
  // Durations take Cursor's dotted form ("Thought · 7s"); qualifiers
  // keep the plain two-tone form ("Thought briefly").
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
        <ChevronDown
          size={12}
          className="cm-worked-chevron"
          data-open={open || undefined}
          aria-hidden
        />
      </button>
      {open ? <div className="cm-thought-body">{body}</div> : null}
    </div>
  );
}
