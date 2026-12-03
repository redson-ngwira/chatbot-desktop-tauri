import { ArrowLeftRight, FolderOpen, Plus, RefreshCw } from 'lucide-react';

interface Props {
  project: string;
  local: boolean;
  modelLoading: boolean;
  modelError: string;
  canSwitchProfile: boolean;
  onSwitchProfile: () => void;
  onRefreshModels: () => void;
  tasks: { id: string; title: string; pending: boolean }[];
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
  local,
  modelLoading,
  modelError,
  canSwitchProfile,
  onSwitchProfile,
  onRefreshModels,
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
        <strong>{local ? 'Local Code' : 'Code workspace'}</strong>
      </div>
      <div className="code-nav">
        <button type="button" disabled={busy} onClick={onOpenFolder}>
          <FolderOpen size={16} aria-hidden /> {project ? 'Change folder' : 'Open folder'}
        </button>
        <button type="button" disabled={busy || !ready} onClick={onNewChat}>
          <Plus size={16} aria-hidden /> New coding task
        </button>
      </div>
      <div className="code-nav code-profile-actions">
        <button type="button" disabled={!canSwitchProfile} onClick={onSwitchProfile}>
          <ArrowLeftRight size={15} aria-hidden /> {local ? 'Use Redchats account' : 'Use Local Code'}
        </button>
        {local && (
          <button type="button" disabled={busy || modelLoading} onClick={onRefreshModels}>
            <RefreshCw size={15} aria-hidden /> {modelLoading ? 'Finding models…' : 'Refresh models'}
          </button>
        )}
        {modelError && <p role="status">{modelError}</p>}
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
                  {(task.pending || (awaiting && taskId === task.id)) && (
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
