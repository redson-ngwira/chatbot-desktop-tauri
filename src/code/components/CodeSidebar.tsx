import { FolderOpen, Plus } from 'lucide-react';

interface Props {
  project: string;
  tasks: { id: string; title: string }[];
  taskId?: string;
  ready: boolean;
  onOpenTask: (id: string) => void;
  awaiting: boolean;
  busy: boolean;
  onNewChat: () => void;
  onOpenFolder: () => void;
}

export default function CodeSidebar({
  project,
  tasks,
  taskId,
  ready,
  onOpenTask,
  awaiting,
  busy,
  onNewChat,
  onOpenFolder,
}: Props) {
  return (
    <aside className="code-sidebar" aria-label="Code workspace">
      <div className="code-sidebar-head">
        <strong>Local workspace</strong>
      </div>
      <div className="code-nav">
        <button type="button" disabled={busy} onClick={onOpenFolder}>
          <FolderOpen size={16} aria-hidden /> {project ? 'Change folder' : 'Open folder'}
        </button>
        <button type="button" disabled={busy || !ready} onClick={onNewChat}>
          <Plus size={16} aria-hidden /> New coding task
        </button>
      </div>
      {project && <p className="code-side-label">{project}</p>}
      {tasks.length > 0 && (
        <section className="code-task-history" aria-label="Saved coding tasks">
          <h2 className="code-side-label">Saved tasks</h2>
          <ul>
            {tasks.map((task) => (
              <li key={task.id}>
                <button
                  className="code-session"
                  type="button"
                  aria-current={taskId === task.id ? 'true' : undefined}
                  disabled={busy && taskId !== task.id}
                  onClick={() => onOpenTask(task.id)}
                >
                  <span>{task.title}</span>
                  {awaiting && taskId === task.id && (
                    <span className="code-awaiting">Awaiting approval</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
