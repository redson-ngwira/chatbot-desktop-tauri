/**
 * One task in the activity rail. Presentation only: the parent owns the
 * task list, the active id, and what opening a task does.
 *
 * `pending` is the legacy convenience flag from the old sidebar (a task
 * waiting on approval with no finer status). An explicit `status` always
 * wins over it; `pending` only maps to the awaiting-approval badge when
 * no status is given.
 */
export type TaskRailStatus =
  | 'idle'
  | 'running'
  | 'awaiting-approval'
  | 'paused'
  | 'failed'
  | 'completed';

export interface TaskRailTask {
  id: string;
  title: string;
  status?: TaskRailStatus;
  pending?: boolean;
}

export interface TaskRowProps {
  task: TaskRailTask;
  active?: boolean;
  disabled?: boolean;
  onOpen: (taskId: string) => void;
}

const STATUS_LABELS: Partial<Record<TaskRailStatus, string>> = {
  running: 'Running',
  'awaiting-approval': 'Awaiting approval',
  paused: 'Paused',
  failed: 'Failed',
  completed: 'Completed',
  // 'idle' deliberately has no badge: it is the uncluttered default row.
};

export default function TaskRow({ task, active = false, disabled = false, onOpen }: TaskRowProps) {
  const status: TaskRailStatus | undefined =
    task.status ?? (task.pending ? 'awaiting-approval' : undefined);
  const badge = status ? STATUS_LABELS[status] : undefined;

  return (
    <li className="cn-task-row-item">
      <button
        type="button"
        className={active ? 'cn-task-row cn-task-row--active' : 'cn-task-row'}
        aria-current={active ? 'true' : undefined}
        title={task.title}
        disabled={disabled}
        onClick={() => onOpen(task.id)}
      >
        <span className="cn-task-row__title">{task.title}</span>
        {badge && (
          <span className={`cn-task-row__badge cn-task-row__badge--${status}`}>{badge}</span>
        )}
      </button>
    </li>
  );
}
