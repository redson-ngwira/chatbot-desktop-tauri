import { Folder, MessageSquare, PanelLeft, PanelRight } from 'lucide-react';
import type { WorkspaceView } from './CodeShell';

export type { WorkspaceView };

export interface WorkspaceToolbarProps {
  /** Project name shown next to the folder icon (falls back to "Code workspace"). */
  project?: string;
  /** Active narrow-width view. */
  view: WorkspaceView;
  /** Whether the task rail is expanded (wide-layout toggle state). */
  tasks: boolean;
  /** Whether the inspector is expanded (wide-layout toggle state). */
  inspector: boolean;
  /** Switch the narrow-width view. */
  show: (view: WorkspaceView) => void;
  toggleTasks: () => void;
  toggleInspector: () => void;
}

/**
 * Shell toolbar: task-rail toggle (wide only), project name, narrow-width
 * view switch (Tasks / Task / Inspect, narrow only), and inspector toggle
 * (wide only). Visibility of the wide/narrow groups is left to CSS classes
 * `.cn-wide-only` / `.cn-narrow-only`.
 */
export default function WorkspaceToolbar({
  project,
  view,
  tasks,
  inspector,
  show,
  toggleTasks,
  toggleInspector,
}: WorkspaceToolbarProps) {
  return (
    <header className="cn-toolbar">
      <button
        type="button"
        className="cn-toolbar-toggle cn-toolbar-toggle-tasks cn-wide-only"
        aria-label="Toggle task list"
        aria-pressed={tasks}
        title="Toggle task list"
        onClick={toggleTasks}
      >
        <PanelLeft size={17} aria-hidden />
      </button>
      <span className="cn-toolbar-project">
        <Folder size={15} aria-hidden /> {project || 'Code workspace'}
      </span>
      <div className="cn-toolbar-view-switch cn-narrow-only" role="group" aria-label="Workspace view">
        <button
          type="button"
          className={view === 'tasks' ? 'cn-toolbar-view-button cn-is-active' : 'cn-toolbar-view-button'}
          onClick={() => show('tasks')}
          aria-pressed={view === 'tasks'}
        >
          <PanelLeft size={15} aria-hidden /> Tasks
        </button>
        <button
          type="button"
          className={view === 'conversation' ? 'cn-toolbar-view-button cn-is-active' : 'cn-toolbar-view-button'}
          onClick={() => show('conversation')}
          aria-pressed={view === 'conversation'}
        >
          <MessageSquare size={15} aria-hidden /> Task
        </button>
        <button
          type="button"
          className={view === 'inspector' ? 'cn-toolbar-view-button cn-is-active' : 'cn-toolbar-view-button'}
          onClick={() => show('inspector')}
          aria-pressed={view === 'inspector'}
        >
          <PanelRight size={15} aria-hidden /> Inspect
        </button>
      </div>
      <button
        type="button"
        className="cn-toolbar-toggle cn-toolbar-toggle-inspector cn-wide-only"
        aria-label="Toggle project inspector"
        aria-pressed={inspector}
        title="Toggle project inspector"
        onClick={toggleInspector}
      >
        <PanelRight size={17} aria-hidden />
      </button>
    </header>
  );
}
