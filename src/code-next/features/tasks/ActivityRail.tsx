import { Folder, FolderOpen, Inbox, Plus } from 'lucide-react';
import TaskRow, { type TaskRailTask } from './TaskRow';

/**
 * Left activity rail (redesign §4): saved projects, tasks under the
 * active project, and the pending-approvals inbox.
 *
 * Fully props-driven presentation — no fetching, no local state beyond
 * rendering. The integrator owns data and actions:
 * - `tasks` must already be scoped to the active project.
 * - `activeProjectId` may be replaced by `activeProject`; the latter
 *   also covers an open folder that is not in the saved list yet
 *   (it is synthesised as the first row, as the old sidebar did).
 * - Clicking the already-active project does not re-fire
 *   `onReopenProject`; the row stays focusable with
 *   `aria-current="location"` so it stays discoverable.
 * - `onOpenApproval` is optional: without it, an approval with a
 *   `taskId` opens that task; an approval with neither renders as
 *   plain informational text.
 *
 * State presentation follows the pane-scoped triad: loading and empty
 * lines are `role="status"`, errors are `role="alert"` (with an
 * optional Retry that stays inside this pane, not a global banner).
 * Empty lines are suppressed while loading so a slow load does not
 * flash "no projects / no tasks" before real data arrives.
 */
export interface ActivityRailProject {
  id: string;
  name: string;
  path: string;
}

export interface ActivityRailPendingApproval {
  id: string;
  title: string;
  taskId?: string;
  projectName?: string;
}

export interface ActivityRailProps {
  projects: ActivityRailProject[];
  activeProject?: ActivityRailProject | null;
  activeProjectId?: string | null;
  /** Tasks for the active project only (parent scopes them). */
  tasks: TaskRailTask[];
  activeTaskId?: string | null;
  pendingApprovals: ActivityRailPendingApproval[];
  onReopenProject: (projectId: string) => void;
  onOpenTask: (taskId: string) => void;
  onNewTask: () => void;
  onOpenFolder: () => void;
  onOpenApproval?: (approvalId: string) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** Disables reopen/new/open while another operation is in flight. */
  busy?: boolean;
  /**
   * Whether a new task can be created in the active project.
   * Defaults to "an active project is resolved".
   */
  canCreateTask?: boolean;
}

export type { TaskRailTask };

export default function ActivityRail({
  projects,
  activeProject,
  activeProjectId,
  tasks,
  activeTaskId,
  pendingApprovals,
  onReopenProject,
  onOpenTask,
  onNewTask,
  onOpenFolder,
  onOpenApproval,
  loading = false,
  error,
  onRetry,
  busy = false,
  canCreateTask,
}: ActivityRailProps) {
  const resolvedActiveProject: ActivityRailProject | null =
    activeProject ??
    projects.find((entry) => entry.id === activeProjectId) ??
    null;
  const projectRows =
    resolvedActiveProject &&
    !projects.some(
      (entry) => entry.id === resolvedActiveProject.id || entry.path === resolvedActiveProject.path,
    )
      ? [resolvedActiveProject, ...projects]
      : projects;

  const createTaskDisabled = busy || !(canCreateTask ?? resolvedActiveProject !== null);

  return (
    <aside className="cn-activity-rail" aria-label="Code activity rail" aria-busy={loading || undefined}>
      <div className="cn-activity-rail__actions">
        <button
          type="button"
          className="cn-activity-rail__action cn-activity-rail__action--primary"
          disabled={createTaskDisabled}
          title={resolvedActiveProject ? undefined : 'Open a project first'}
          onClick={onNewTask}
        >
          <Plus size={15} aria-hidden />
          New task
        </button>
        <button
          type="button"
          className="cn-activity-rail__action"
          disabled={busy}
          onClick={onOpenFolder}
        >
          <FolderOpen size={15} aria-hidden />
          Open folder
        </button>
      </div>

      {loading && (
        <p className="cn-activity-rail__message cn-activity-rail__message--loading" role="status">
          Loading projects and tasks…
        </p>
      )}

      {error && (
        <div className="cn-activity-rail__error">
          <p className="cn-activity-rail__message cn-activity-rail__message--error" role="alert">
            {error}
          </p>
          {onRetry && (
            <button type="button" className="cn-activity-rail__retry" onClick={onRetry}>
              Retry
            </button>
          )}
        </div>
      )}

      <section className="cn-activity-rail__section" aria-label="Saved projects">
        <h2 className="cn-activity-rail__heading">Projects</h2>
        {projectRows.length === 0 && !loading && !error ? (
          <p className="cn-activity-rail__message cn-activity-rail__message--empty" role="status">
            No saved projects yet. Open a folder to add one.
          </p>
        ) : (
          <ul className="cn-projects__list">
            {projectRows.map((entry) => {
              const isActive = entry.id === resolvedActiveProject?.id;
              return (
                <li key={entry.id} className="cn-projects__item">
                  <button
                    type="button"
                    className={isActive ? 'cn-project-row cn-project-row--active' : 'cn-project-row'}
                    aria-current={isActive ? 'location' : undefined}
                    title={entry.path}
                    disabled={!isActive && busy}
                    onClick={() => {
                      if (!isActive) onReopenProject(entry.id);
                    }}
                  >
                    <Folder size={14} aria-hidden className="cn-project-row__icon" />
                    <span className="cn-project-row__name">{entry.name}</span>
                    <span className="cn-project-row__path">{entry.path}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section
        className="cn-activity-rail__section"
        aria-label={
          resolvedActiveProject ? `Tasks in ${resolvedActiveProject.name}` : 'Tasks'
        }
      >
        <h2 className="cn-activity-rail__heading">Tasks</h2>
        {!resolvedActiveProject ? (
          !loading && (
            <p className="cn-activity-rail__message cn-activity-rail__message--empty" role="status">
              No project open. Open a folder to see its tasks.
            </p>
          )
        ) : tasks.length === 0 ? (
          !loading &&
          !error && (
            <p className="cn-activity-rail__message cn-activity-rail__message--empty" role="status">
              No tasks in {resolvedActiveProject.name} yet. Create one to get started.
            </p>
          )
        ) : (
          <ul className="cn-tasks__list" aria-label={`Tasks in ${resolvedActiveProject.name}`}>
            {tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                active={task.id === activeTaskId}
                disabled={busy && task.id !== activeTaskId}
                onOpen={onOpenTask}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="cn-activity-rail__section" aria-label="Pending approvals inbox">
        <h2 className="cn-activity-rail__heading cn-approval-inbox__heading">
          <Inbox size={14} aria-hidden />
          Inbox
          <span
            className="cn-approval-inbox__count"
            aria-label={`${pendingApprovals.length} pending ${
              pendingApprovals.length === 1 ? 'approval' : 'approvals'
            }`}
          >
            {pendingApprovals.length}
          </span>
        </h2>
        {pendingApprovals.length === 0 ? (
          !loading && (
            <p className="cn-activity-rail__message cn-activity-rail__message--empty" role="status">
              No pending approvals.
            </p>
          )
        ) : (
          <ul className="cn-approval-inbox__list">
            {pendingApprovals.map((approval) => {
              const openApproval = onOpenApproval
                ? () => onOpenApproval(approval.id)
                : approval.taskId
                  ? () => onOpenTask(approval.taskId as string)
                  : undefined;
              const label = (
                <>
                  <span className="cn-approval-inbox__title">{approval.title}</span>
                  {approval.projectName && (
                    <span className="cn-approval-inbox__meta">{approval.projectName}</span>
                  )}
                </>
              );
              return (
                <li key={approval.id} className="cn-approval-inbox__item">
                  {openApproval ? (
                    <button
                      type="button"
                      className="cn-approval-inbox__row"
                      aria-current={
                        approval.taskId && approval.taskId === activeTaskId ? 'true' : undefined
                      }
                      title={approval.title}
                      onClick={openApproval}
                    >
                      {label}
                    </button>
                  ) : (
                    <span className="cn-approval-inbox__row" title={approval.title}>
                      {label}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </aside>
  );
}
