import type { CSSProperties, ReactNode } from 'react';
import InspectorDivider, {
  clampInspectorWidth,
  DEFAULT_INSPECTOR_WIDTH,
} from './InspectorDivider';

/** Narrow-width view: which single region is shown (wide widths show all open regions). */
export type WorkspaceView = 'tasks' | 'conversation' | 'inspector';

export interface CodeShellProps {
  /** Optional top row (e.g. WorkspaceToolbar), rendered above the regions. */
  toolbar?: ReactNode;
  /** Left activity/task rail slot. Omitted = no rail region. */
  rail?: ReactNode;
  /** Center conversation slot. */
  conversation: ReactNode;
  /** Right inspector slot. Omitted = no inspector region and no divider. */
  inspector?: ReactNode;
  /**
   * Whether the rail is expanded (default true). Collapsed rails stay mounted
   * and are hidden by CSS via `data-tasks-open`, so pane state is preserved.
   */
  tasksOpen?: boolean;
  /**
   * Whether the inspector is expanded (default true). Collapsed inspectors
   * stay mounted and are hidden by CSS via `data-inspector-open`, so pane
   * state (terminal, browser, editor) is preserved.
   */
  inspectorOpen?: boolean;
  /** Narrow-width view switching (default 'conversation'). */
  view?: WorkspaceView;
  /** Inspector width in px, clamped to 320..760 (default 460). `width` is accepted as an alias. */
  inspectorWidth?: number;
  width?: number;
  /** Called with the clamped width while the divider is dragged or keyed. `onResize` is accepted as an alias. */
  onInspectorResize?: (width: number) => void;
  onResize?: (width: number) => void;
}

/**
 * Three-region Code shell: left rail, conversation, and a resizable inspector.
 *
 * Layout is expressed for the styles slice, not by unmounting panes:
 * - root `.cn-shell` carries `data-view`, `data-tasks-open`,
 *   `data-inspector-open`, and the `--cn-inspector-width` CSS custom property
 *   (clamped value, px string);
 * - regions are `.cn-shell-rail`, `.cn-shell-conversation`,
 *   `.cn-shell-inspector` (id `cn-code-inspector`), and the divider is the
 *   `.cn-inspector-divider` grid item between conversation and inspector;
 * - narrow widths are expected to show only the region matching `data-view`
 *   (tasks/conversation/inspector) and hide the divider.
 *
 * The divider is rendered only when an inspector slot and a resize handler
 * are provided and the inspector is open.
 */
export default function CodeShell({
  toolbar,
  rail,
  conversation,
  inspector,
  tasksOpen,
  inspectorOpen,
  view = 'conversation',
  inspectorWidth,
  width,
  onInspectorResize,
  onResize,
}: CodeShellProps) {
  const railOpen = tasksOpen ?? true;
  const panelOpen = inspectorOpen ?? true;
  const effectiveWidth = clampInspectorWidth(inspectorWidth ?? width ?? DEFAULT_INSPECTOR_WIDTH);
  const effectiveResize = onInspectorResize ?? onResize;
  const hasInspector = inspector != null;
  const showDivider = hasInspector && panelOpen && effectiveResize !== undefined;

  return (
    <div
      className="cn-shell"
      data-view={view}
      data-tasks-open={railOpen}
      data-inspector-open={panelOpen}
      style={{ '--cn-inspector-width': `${effectiveWidth}px` } as CSSProperties}
    >
      {toolbar != null && <div className="cn-shell-toolbar">{toolbar}</div>}
      {rail != null && (
        <aside className="cn-shell-rail" data-region="tasks" aria-label="Tasks">
          {rail}
        </aside>
      )}
      <div className="cn-shell-conversation" data-region="conversation">
        {conversation}
      </div>
      {showDivider && (
        <InspectorDivider width={effectiveWidth} onResize={effectiveResize} controlsId="cn-code-inspector" />
      )}
      {hasInspector && (
        <section id="cn-code-inspector" className="cn-shell-inspector" data-region="inspector" aria-label="Inspector">
          {inspector}
        </section>
      )}
    </div>
  );
}
