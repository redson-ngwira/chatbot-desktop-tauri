import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ChatMessage } from '../app/data.ts';
import { PLAN_BUILD_LABELS, type PlanBuildKind } from './planBuild.ts';

type PlanMessage = Extract<ChatMessage, { kind: 'plan' }>;

/**
 * Plan card (Cursor 23_07_49): "Created Plan" eyebrow + title + chevron.
 * Expanded, the eyebrow becomes "Review Plan" with the orange Build button.
 * Every Build action calls the host-owned send seam; the busy state comes
 * from the data source, never from a local `building` flag.
 */
export default function PlanCard({
  message,
  defaultOpen = false,
  onBuild,
  building = false,
}: {
  message: PlanMessage;
  /** Sticky foot card (23_07_49) starts expanded as "Review Plan". */
  defaultOpen?: boolean;
  /** Real send for Build/Build Locally/Build in Parallel; absent = disabled. */
  onBuild?: (kind: PlanBuildKind) => void;
  /** Host sending state for the active session. */
  building?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [buildMenuOpen, setBuildMenuOpen] = useState(false);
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
            <span className="cm-plan-build-wrap">
              <button
                type="button"
                className="cm-plan-build cm-plan-build-main"
                disabled={building || !onBuild}
                title={onBuild ? undefined : 'Build needs a data-source send'}
                onClick={() => onBuild?.('build')}
              >
                {building ? 'Building…' : PLAN_BUILD_LABELS.build}
              </button>
              <button
                type="button"
                className="cm-plan-build-chev"
                aria-label="Build options"
                aria-haspopup="menu"
                aria-expanded={buildMenuOpen}
                disabled={building || !onBuild}
                onClick={() => setBuildMenuOpen((v) => !v)}
              >
                <ChevronDown size={13} aria-hidden />
              </button>
              {buildMenuOpen ? (
                <div className="cm-plan-build-menu" role="menu" aria-label="Build options">
                  {(['local', 'parallel'] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      role="menuitem"
                      onClick={() => { onBuild?.(kind); setBuildMenuOpen(false); }}
                    >
                      {PLAN_BUILD_LABELS[kind]}
                    </button>
                  ))}
                </div>
              ) : null}
            </span>
          </div>
        </>
      ) : null}
    </div>
  );
}
