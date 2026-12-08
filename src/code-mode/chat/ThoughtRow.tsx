import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * "Thought briefly" / "Thought 2s" header above an assistant reply.
 * When the reply carries a thought body (reasoning text shown greyed
 * under the header in the screenshots, e.g. 23_07_10), the header
 * toggles it; the body starts expanded, matching that frame.
 */
export default function ThoughtRow({ label, body }: { label: string; body?: string }) {
  const [open, setOpen] = useState(Boolean(body));
  if (!body) {
    return (
      <div className="cm-thought">
        <span>{label}</span>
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
        <span>{label}</span>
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
