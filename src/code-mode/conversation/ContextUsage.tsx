// Composer-adjacent context readout + breakdown tray (C-37; shell
// slot S-23 — shell owns placement/gating, conversation renders,
// session `budgetStatus` data is shaped by the host into
// ContextUsageInput). Provider-exact % drives the ring; the
// heuristic breakdown is labelled estimate; exact counts are
// locale-grouped and visually distinct. No cost figure is ever
// shown (no backend cost field exists — G-31). Hovering a tray row
// highlights its ring segment and vice versa (cross-highlight).
// ContextSection is the solver-width-gated derived Trace section:
// derived facts only, never stored truth.

import { useMemo, useState } from 'react';
import {
  donutSegments, formatContextUsage,
  type ContextSection, type ContextUsageInput,
} from './contextUsage.ts';
import './conversation.css';

export interface ContextUsageProps {
  usage: ContextUsageInput;
  /** Window tokens for ring segment shares (exact or heuristic). */
  windowTokens?: number;
  locale?: string;
}

export function ContextUsage(props: ContextUsageProps) {
  const [openTray, setOpenTray] = useState(false);
  const [active, setActive] = useState<ContextSection | null>(null);
  const view = useMemo(
    () => formatContextUsage(props.usage, props.locale),
    [props.usage, props.locale]);
  const segments = useMemo(
    () => donutSegments(view.rows, props.windowTokens),
    [view.rows, props.windowTokens]);
  if (view.percentLabel === null) return null;
  const radius = 15;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <span className="cm-conv-context" data-context-slot="s-23">
      <button type="button" className="cm-conv-context-btn"
        aria-expanded={openTray}
        aria-label={view.percentLabel !== null
          ? `Context usage ${view.percentLabel} (${view.percentBasis})`
          : 'Context usage unavailable'}
        onClick={() => setOpenTray((v) => !v)}>
        <svg className="cm-conv-ring" width="36" height="36" viewBox="0 0 36 36"
          aria-hidden="true">
          <circle cx="18" cy="18" r={radius} className="cm-conv-ring-track" />
          {segments.length > 0 ? segments.map((seg) => {
            const dash = seg.fractionOfWindow * circumference;
            const el = (
              <circle key={seg.section} cx="18" cy="18" r={radius}
                className={`cm-conv-ring-seg${active === seg.section ? ' cm-conv-ring-active' : ''}`}
                strokeDasharray={`${dash} ${Math.max(0, circumference - dash)}`}
                strokeDashoffset={-offset}
                onMouseEnter={() => setActive(seg.section)}
                onMouseLeave={() => setActive(null)} />
            );
            offset += dash;
            return el;
          }) : (
            <circle cx="18" cy="18" r={radius} className="cm-conv-ring-arc"
              strokeDasharray={`${(view.barPercent / 100) * circumference} ${circumference}`} />
          )}
        </svg>
        <span className="cm-conv-context-pct">
          {view.percentLabel ?? '—'}
          {view.percentBasis === 'estimate' ? ' est.' : ''}
        </span>
      </button>
      {openTray ? (
        <span className="cm-conv-context-tray" role="region"
          aria-label="Context usage breakdown">
          <span className="cm-conv-context-note">{view.note}</span>
          {view.totalFormatted !== null ? (
            <span className={`cm-conv-context-total cm-conv-basis-${view.totalBasis}`}>
              Total {view.totalFormatted} tokens ({view.totalBasis})
            </span>
          ) : null}
          {view.rows.map((row) => (
            <span key={row.section}
              className={`cm-conv-context-row cm-conv-basis-${row.basis}${active === row.section ? ' cm-conv-selected' : ''}`}
              onMouseEnter={() => setActive(row.section)}
              onMouseLeave={() => setActive(null)}>
              <span>{row.section}</span>
              <span>{row.formatted} tokens</span>
              <span className="cm-conv-context-basis">
                {row.basis === 'exact' ? 'exact' : 'estimate'}
              </span>
            </span>
          ))}
          {view.rows.length === 0 ? (
            <span className="cm-conv-note">No breakdown reported yet.</span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

export interface ContextSectionProps {
  usage: ContextUsageInput;
  environment?: string;
  instructions?: string;
  changesCount?: number;
  locale?: string;
}

/** Derived Trace-tab Context section (C-37 second half). */
export function ContextSection(props: ContextSectionProps) {
  const view = useMemo(
    () => formatContextUsage(props.usage, props.locale),
    [props.usage, props.locale]);
  return (
    <section className="cm-conv-context-section" aria-label="Context (derived)">
      <h3>Context</h3>
      <p className="cm-conv-note">Derived for this view — not stored truth.</p>
      {props.environment !== undefined ? <p>Environment: {props.environment}</p> : null}
      {props.instructions !== undefined ? <p>Instructions: {props.instructions}</p> : null}
      {props.changesCount !== undefined ? (
        <p>Changes: {props.changesCount}</p>
      ) : null}
      <p>
        Context usage: {view.percentLabel ?? 'unavailable'}
        {view.totalFormatted !== null ? ` · ${view.totalFormatted} tokens (${view.totalBasis})` : ''}
      </p>
      <p className="cm-conv-note">{view.note}</p>
    </section>
  );
}
