// Inspector surface host (S-04, S-07, S-08, S-12, S-15, S-23): tab strip
// + mounted-but-hidden pane host + derived badge slot. This file is the
// ONE shell mounting point for the keyboard-focus surface stack:
// `SurfaceStackMount` wraps the frame with 15a's SurfaceStackProvider
// (sole precedence/Esc-ladder owner, X-05/S-08). Pane identity (S-04):
// every pane renders once, in order, inactive panes only `hidden` —
// scroll/drafts/filters/subscriptions survive switches and hidden panes
// keep updating, keeping derived badges honest (S-07; badges arrive as
// seam-derived data, never hand-kept booleans). No InspectorTabs.tsx
// exists: this strip is that component (F-01/X-06), consuming K6 roving
// behaviour from RegionLayout.rovingTabIndex. No shell-local restore
// helper (S-18).

import { useRef, useState, type ReactNode } from 'react';
import { rovingTabIndex } from './RegionLayout.ts';
import {
  SurfaceStackProvider,
  type SurfaceStackProviderProps,
} from './SurfaceStack.tsx';

export type { SurfaceStackProviderProps };

/** The single 15a provider mount for the whole shell (S-08 handoff). */
export function SurfaceStackMount(props: SurfaceStackProviderProps) {
  return <SurfaceStackProvider {...props} />;
}

export type InspectorBadgeKind = 'attention' | 'running' | 'ready' | 'info';

export interface InspectorPaneFailure {
  /** Named failure (e.g. pane mount failed) shown inside the pane. */
  name: string;
  message: string;
  onRetry?: () => void;
}

export interface InspectorPaneDef {
  id: string;
  label: string;
  content: ReactNode;
  /** Derived badge text (pending changes, failures, running, ready). */
  badge?: string | null;
  badgeKind?: InspectorBadgeKind;
  /** Named mount failure rendered inside the pane (S-12), if any. */
  failure?: InspectorPaneFailure | null;
  /** Expected content not yet present: skeleton + status, never blank. */
  loading?: boolean;
  /** Per-active-pane strip action (e.g. Review pop-out toggle, F21). */
  headerAction?: ReactNode;
}

export interface SurfaceHostProps {
  panes?: readonly InspectorPaneDef[];
  /** Controlled active pane (store panel via CodeModeRoot); falls back
   * to internal state, then the first pane. */
  activeId?: string | null;
  onActiveChange?(id: string): void;
  onClose?(): void;
  /** S-23 derived Context section mount (conversation-owned rendering);
   * caller gates it with isContextSectionVisible. Mounted inside the
   * named pane, hidden with it. */
  contextSection?: ReactNode;
  contextSectionPaneId?: string;
}

export function SurfaceHost(props: SurfaceHostProps) {
  const panes = props.panes ?? fixtureInspectorPanes();
  const [internalId, setInternalId] = useState<string | null>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());

  const activeId =
    (props.activeId && panes.some((pane) => pane.id === props.activeId) ? props.activeId : null) ??
    (internalId && panes.some((pane) => pane.id === internalId) ? internalId : null) ??
    panes[0]?.id ??
    null;

  const activate = (id: string, focus = false) => {
    setInternalId(id);
    props.onActiveChange?.(id);
    if (focus) tabRefs.current.get(id)?.focus({ preventScroll: true });
  };

  const onStripKeyDown = (event: React.KeyboardEvent) => {
    const index = panes.findIndex((pane) => pane.id === activeId);
    if (index < 0) return;
    const next = rovingTabIndex(index, event.key, panes.length);
    if (next === index || next < 0) {
      if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
      }
      return;
    }
    event.preventDefault();
    const target = panes[next];
    if (target) activate(target.id, true); // arrows move focus AND activate (K6)
  };

  const activePane = panes.find((pane) => pane.id === activeId);

  return (
    <div className="cm-pane-host" data-shell-region="inspector">
      <div className="cm-inspector-strip" role="tablist" aria-label="Inspector"
        onKeyDown={onStripKeyDown}>
        {panes.map((pane) => {
          const selected = pane.id === activeId;
          const tabLabel = pane.badge ? `${pane.label} — ${pane.badge}` : pane.label;
          return (
            <button
              key={pane.id}
              type="button"
              role="tab"
              id={`cm-tab-${pane.id}`}
              className="cm-tab"
              aria-selected={selected}
              aria-controls={`cm-pane-${pane.id}`}
              aria-label={tabLabel}
              tabIndex={selected ? 0 : -1}
              ref={(element) => {
                if (element) tabRefs.current.set(pane.id, element);
                else tabRefs.current.delete(pane.id);
              }}
              onClick={() => activate(pane.id)}
            >
              <span>{pane.label}</span>
              {pane.badge ? (
                <span className="cm-tab-badge" data-kind={pane.badgeKind ?? 'info'}
                  aria-hidden="true">
                  {pane.badge}
                </span>
              ) : null}
            </button>
          );
        })}
        {activePane?.headerAction}
        {props.onClose ? (
          <button type="button" className="cm-btn cm-inspector-close"
            aria-label="Close inspector" title="Close inspector" onClick={props.onClose}>
            ×
          </button>
        ) : null}
      </div>

      {panes.map((pane) => {
        const selected = pane.id === activeId;
        const showContext =
          props.contextSection !== undefined &&
          pane.id === (props.contextSectionPaneId ?? 'trace');
        return (
          <section key={pane.id} className="cm-pane" role="tabpanel"
            id={`cm-pane-${pane.id}`} aria-labelledby={`cm-tab-${pane.id}`}
            aria-label={pane.label} hidden={!selected}>
            <h3 className="cm-pane-title">{pane.label}</h3>
            {pane.failure ? (
              <div className="cm-pane-failure" role="alert">
                <p>
                  <span className="cm-pane-failure-name">{pane.failure.name}</span>
                  {': '}
                  {pane.failure.message}
                </p>
                {pane.failure.onRetry ? (
                  <button type="button" className="cm-btn" onClick={pane.failure.onRetry}>Try again</button>
                ) : null}
              </div>
            ) : (
              <>
                {pane.loading ? (
                  <>
                    <div className="cm-pane-skeleton" aria-hidden="true" />
                    <p role="status">Loading {pane.label}…</p>
                  </>
                ) : null}
                <div hidden={pane.loading === true}>{pane.content}</div>
              </>
            )}
            {showContext ? (
              <div className="cm-pane-context-section" data-context-section="trace">
                {props.contextSection}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

// --- F5 seam fixtures ---------------------------------------------------------
// Two throwaway pane bodies proving mounted-hidden identity and
// concession against the frame (PLAN F5 seam folder). Each owns a draft
// field: type, switch tabs/tasks, shrink the window — the draft and the
// scroll position survive because the pane is hidden, never unmounted.
// F6+ replaces these with the real conversation/inspector panes.

export function ShellFixturePaneBody(props: { title: string; detail: string }) {
  const [draft, setDraft] = useState('');
  return (
    <div className="cm-fixture-pane" data-fixture-pane={props.title}>
      <p>
        <strong>{props.title}</strong>
        <span className="cm-fixture-tag">fixture</span>
      </p>
      <p>{props.detail}</p>
      <label className="cm-fixture-form">
        Fixture field (identity check)
        <input className="cm-shell-input" value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Type, then switch tabs — this survives" />
      </label>
      <div className="cm-fixture-scroll" aria-label={`${props.title} fixture scroll area`}>
        {Array.from({ length: 12 }, (_, index) => (
          <p key={index}>Fixture line {index + 1}: scroll must survive a tab switch.</p>))}
      </div>
    </div>
  );
}

export function fixtureInspectorPanes(reviewContent?: ReactNode): InspectorPaneDef[] {
  return [
    {
      id: 'fixture-review',
      label: 'Review',
      content: reviewContent ?? (
        <ShellFixturePaneBody
          title="Review fixture pane"
          detail="Throwaway F5 seam pane standing in for the review folder surface (F8+)."
        />
      ),
    },
    {
      id: 'fixture-trace',
      label: 'Trace',
      content: (
        <ShellFixturePaneBody
          title="Trace fixture pane"
          detail="Throwaway F5 seam pane. The S-23 Context section mounts in this pane when conversation supplies it."
        />
      ),
    },
  ];
}
