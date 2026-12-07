import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ChatMessage } from '../app/data.ts';

type PlanMessage = Extract<ChatMessage, { kind: 'plan' }>;

/**
 * Plan card (Cursor 23_07_49): "Created Plan" eyebrow + title + chevron.
 * Expanded, the eyebrow becomes "Review Plan" (the state shown at the
 * foot of the plan view) and the summary appears with the orange Build
 * button. Building is local-only until the real data seam lands.
 */
export default function PlanCard({ message }: { message: PlanMessage }) {
  const [open, setOpen] = useState(false);
  const [building, setBuilding] = useState(false);
  // Foundation mock fixture ships title='Created Plan', summary='<name>'
  // (swapped vs the screenshot); render the screenshot layout either way.
  const swapped = /^created plan$/i.test(message.title.trim());
  const displayTitle = swapped ? message.summary : message.title;
  const displaySummary = swapped ? '' : message.summary;

  return (
    <div className="cm-plan-card">
      <button
        type="button"
        className="cm-plan-head"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>
          <span className="cm-plan-eyebrow">{open ? 'Review Plan' : 'Created Plan'}</span>
          <span className="cm-plan-title" style={{ display: 'block' }}>
            {displayTitle}
          </span>
        </span>
        <ChevronRight size={15} className="cm-tool-chevron" data-open={open || undefined} aria-hidden />
      </button>
      {open ? (
        <>
          {displaySummary ? <div className="cm-plan-summary">{displaySummary}</div> : null}
          <div className="cm-plan-actions">
            <button
              type="button"
              className="cm-plan-build"
              disabled={building}
              onClick={() => setBuilding(true)}
            >
              {building ? 'Building…' : 'Build'}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
