// Three-region frame (S-05, S-06, S-14, S-21): rail / conversation /
// inspector in one row, resizable + collapsible, degrading by concession
// (RegionLayout), never by cliff or stacked regions. Mounted identity
// (S-04): every slot renders once and stays mounted; hiding is only
// `hidden`/display:none — stored-closed, derived-closed, task-switch and
// one-view alike. One-view (S-05) enters from derived-closed: inspector
// takes the centre, conversation stays mounted-but-hidden, and the
// stored record never disagrees with the render. Writes flow one way:
// read F3a {width, inspector, tasks}, write via onLayoutPatch; percent
// and derived state stay ephemeral here, never dispatched.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { LayoutPreference } from '../store/preferences.ts';
import type { CodeView } from '../store/selection.ts';
import {
  resolvePreferredWidth, solveConcession,
  type EphemeralLayoutRecord, type RailModePreference,
} from './RegionLayout.ts';
import { RegionDivider } from './RegionDivider.tsx';
import './theme-tokens.css';
import './workspace-frame.css';

export interface WorkspaceFrameProps {
  /** Stored layout preference from the F3a store (via CodeModeRoot). */
  layout: LayoutPreference;
  onLayoutPatch(patch: Partial<LayoutPreference>): void;
  /** Optional committed-toggle handlers (parent also fixes the view). */
  onToggleInspector?(open: boolean): void;
  onToggleTasks?(open: boolean): void;
  tasks: ReactNode;
  conversation: ReactNode;
  inspector: ReactNode;
  /** Chrome slot: ProfileSwitch + CommandPaletteHost (shell-owned). */
  header?: ReactNode;
  /** Boot/account honesty line (S-12) from the composition root. */
  notice?: ReactNode;
  /** StatusStack mount (S-13) from the composition root. */
  statusSlot?: ReactNode;
  /** S-11 switcher slot (conversation controls) + S-23 context slot. */
  switcherSlot?: ReactNode;
  contextSlot?: ReactNode;
  /** S-26 run-activity slot (errors-owned rendering, F14). */
  runActivitySlot?: ReactNode;
  /** S-21 task key + S-05 view for one-view entry below the cliff. */
  activeTaskId?: string | null;
  view?: CodeView;
  onViewChange?(view: CodeView): void;
  /** Fixture/test viewport override; otherwise measured from the root. */
  viewportWidth?: number;
  defaultRailModePreference?: RailModePreference;
  theme?: 'light' | 'dark';
}

export function WorkspaceFrame(props: WorkspaceFrameProps) {
  const { layout } = props;
  const rootRef = useRef<HTMLDivElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const [railPreference, setRailPreference] = useState<RailModePreference>(
    props.defaultRailModePreference ?? 'auto');
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const [ephemeralRecord, setEphemeralRecord] = useState<EphemeralLayoutRecord>(
    { percent: null, viewportWidth: null });
  const [forceClosedKey, setForceClosedKey] = useState<string | null>(null);
  const prevTaskKeyRef = useRef<string | undefined>(undefined);

  const taskKey = props.activeTaskId ?? '';
  const viewport = props.viewportWidth !== undefined && props.viewportWidth > 0
    ? Math.round(props.viewportWidth)
    : measuredWidth;

  useEffect(() => {
    if (props.viewportWidth !== undefined) return;
    const element = rootRef.current;
    if (element === null) return;
    const measure = () => setMeasuredWidth(Math.round(element.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width !== undefined) setMeasuredWidth(Math.round(width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [props.viewportWidth]);


  // S-21: an actual task switch (not first mount) derives the inspector
  // closed for the new task key until the user reopens it. Panes stay
  // mounted; the stored inspector preference is untouched.
  useEffect(() => {
    if (prevTaskKeyRef.current === undefined) {
      prevTaskKeyRef.current = taskKey;
      return;
    }
    if (prevTaskKeyRef.current !== taskKey) {
      prevTaskKeyRef.current = taskKey;
      setForceClosedKey(taskKey);
    }
  }, [taskKey]);

  const derived = solveConcession({ viewportWidth: viewport,
    storedWidth: resolvePreferredWidth(layout.width, ephemeralRecord, viewport),
    inspectorOpen: layout.inspector, tasksOpen: layout.tasks,
    railModePreference: railPreference,
    inspectorForceClosed: forceClosedKey !== null && forceClosedKey === taskKey });

  // S-02 ephemeral record: remember where each rendered width/percent
  //pairing was seen so exact px can restore at its saved viewport.
  // Component state only — this never reaches the store.
  useEffect(() => {
    if (!derived.inspectorOpen || !derived.measured || derived.inspectorPercent === null) return;
    const { inspectorPercent, viewportWidth } = derived;
    setEphemeralRecord((previous) =>
      previous.percent === inspectorPercent && previous.viewportWidth === viewportWidth
        ? previous
        : { percent: inspectorPercent, viewportWidth },
    );
  }, [derived.inspectorOpen, derived.inspectorPercent, derived.measured, derived.viewportWidth]);

  const setInspector = (open: boolean) => {
    setForceClosedKey(null); // explicit user toggle ends the S-21 derivation
    if (props.onToggleInspector) props.onToggleInspector(open);
    else props.onLayoutPatch({ inspector: open });
  };
  const setTasks = (open: boolean) => {
    if (props.onToggleTasks) props.onToggleTasks(open);
    else props.onLayoutPatch({ tasks: open });
  };

  const oneViewInspector = derived.derivedClosed && props.view === 'inspector';
  const sideInspectorOpen = derived.inspectorOpen && !oneViewInspector;
  const inspectorPixelWidth = dragWidth ?? derived.inspectorWidth;
  const hasConversationBar =
    props.switcherSlot !== undefined || props.contextSlot !== undefined ||
    props.runActivitySlot !== undefined;

  return (
    <div
      ref={rootRef}
      className="code-mode-root cm-frame"
      data-theme={props.theme}
      data-rail-mode={derived.railMode}
      data-inspector-stage={derived.stage}
      data-shell-frame="three-region"
    >
      <div className="cm-frame-header">
        <div className="cm-frame-toggles">
          <button type="button" className="cm-btn" aria-pressed={layout.tasks}
            onClick={() => setTasks(!layout.tasks)}>
            Tasks
          </button>
          <button type="button" className="cm-btn" aria-pressed={layout.inspector}
            aria-describedby={derived.derivedClosed ? 'cm-inspector-derived-note' : undefined}
            onClick={() => setInspector(!layout.inspector)}>
            Inspector
          </button>
        </div>
        {props.header ? <div className="cm-header-slot">{props.header}</div> : null}
      </div>

      {props.notice ? <div className="cm-frame-notice">{props.notice}</div> : null}
      {props.statusSlot ? <div className="cm-status-slot">{props.statusSlot}</div> : null}

      <div className="cm-frame-body">
        <div
          className="cm-rail"
          data-mode={derived.railMode}
          data-shell-region="tasks"
          aria-hidden={derived.railMode === 'hidden' || undefined}
          style={{
            width: derived.railWidth > 0 ? derived.railWidth : undefined,
            display: derived.railMode === 'hidden' ? 'none' : 'flex',
          }}
        >
          <div className="cm-rail-slot">{props.tasks}</div>
          {derived.railMode !== 'hidden' ? (
            <div className="cm-rail-controls">
              <button type="button" className="cm-btn"
                aria-label={derived.railMode === 'expanded' ? undefined : 'Expand task rail'}
                onClick={() => setRailPreference(derived.railMode === 'expanded' ? 'icon' : 'expanded')}>
                {derived.railMode === 'expanded' ? 'Collapse task rail to icons' : '» Tasks'}
              </button>
            </div>
          ) : null}
        </div>

        <div
          className="cm-conversation"
          data-shell-region="conversation"
          aria-hidden={oneViewInspector || undefined}
          style={{ display: oneViewInspector ? 'none' : 'flex' }}
        >
          {derived.oneViewEligible && props.view !== 'inspector' && props.onViewChange ? (
            <div className="cm-one-view-bar">
              <span id="cm-inspector-derived-note">
                {derived.closeReason === 'task-switch'
                  ? 'Inspector closed for this task — its panes stay mounted.'
                  : 'Inspector hidden at this width — its panes stay mounted.'}
              </span>
              <button type="button" className="cm-btn"
                onClick={() => props.onViewChange?.('inspector')}>
                Show inspector
              </button>
            </div>
          ) : null}
          {props.conversation}
          {hasConversationBar ? (
            <div className="cm-conversation-bar">
              {props.runActivitySlot !== undefined ? (
                <div className="cm-run-activity-slot" data-run-activity-slot="s-26">
                  {props.runActivitySlot}
                </div>
              ) : null}
              {props.switcherSlot !== undefined || props.contextSlot !== undefined ? (
                <div className="cm-composer-adjacent-row">
                  {props.switcherSlot !== undefined ? <span data-switcher-slot="s-11">{props.switcherSlot}</span> : null}
                  {props.contextSlot !== undefined ? <span data-context-slot="s-23">{props.contextSlot}</span> : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {sideInspectorOpen ? (
          <RegionDivider width={inspectorPixelWidth}
            onCommit={(width) => props.onLayoutPatch({ width })} onPreview={setDragWidth} />
        ) : null}

        <div
          className="cm-inspector"
          data-shell-region="inspector-region"
          aria-hidden={!sideInspectorOpen && !oneViewInspector || undefined}
          style={oneViewInspector
            ? { flex: '1 1 auto', width: 'auto', display: 'flex' }
            : sideInspectorOpen ? { width: inspectorPixelWidth } : { display: 'none' }}
        >
          {oneViewInspector && props.onViewChange ? (
            <div className="cm-one-view-bar">
              <span>Inspector (one view at a time)</span>
              <button type="button" className="cm-btn"
                onClick={() => props.onViewChange?.('conversation')}>
                Back to conversation
              </button>
            </div>
          ) : null}
          {props.inspector}
        </div>
      </div>
    </div>
  );
}
