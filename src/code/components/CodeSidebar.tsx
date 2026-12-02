import { FolderOpen, Plus } from 'lucide-react';

interface Props {
  project: string;
  title: string;
  awaiting: boolean;
  busy: boolean;
  onNewChat: () => void;
  onOpenFolder: () => void;
}

export default function CodeSidebar({
  project,
  title,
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
        <button type="button" disabled={busy} onClick={onNewChat}>
          <Plus size={16} aria-hidden /> New coding task
        </button>
      </div>
      {project && <p className="code-side-label">{project}</p>}
      {title && (
        <p className="code-session">
          {title}
          {awaiting && <span className="code-awaiting">Awaiting approval</span>}
        </p>
      )}
    </aside>
  );
}
