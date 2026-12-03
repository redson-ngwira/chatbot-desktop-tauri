import { Folder, MessageSquare, PanelLeft, PanelRight } from 'lucide-react';
import type { WorkspaceView } from './workspaceLayout';

interface Props {
  project: string;
  view: WorkspaceView;
  tasks: boolean;
  inspector: boolean;
  show: (view: WorkspaceView) => void;
  toggleInspector: () => void;
  toggleTasks: () => void;
}

export default function WorkspaceToolbar({ project, view, tasks, inspector, show, toggleInspector, toggleTasks }: Props) {
  return (
    <header className="code-workspace-toolbar">
      <button className="code-large-layout" type="button" aria-label="Toggle task list" aria-pressed={tasks}
        onClick={toggleTasks}><PanelLeft size={17} aria-hidden /></button>
      <span className="code-workspace-project"><Folder size={15} aria-hidden /> {project || 'Code workspace'}</span>
      <div className="code-small-layout" role="group" aria-label="Workspace view">
        <button type="button" onClick={() => show('tasks')} aria-pressed={view === 'tasks'}><PanelLeft size={15} aria-hidden /> Tasks</button>
        <button type="button" onClick={() => show('conversation')} aria-pressed={view === 'conversation'}><MessageSquare size={15} aria-hidden /> Task</button>
        <button type="button" onClick={() => show('inspector')} aria-pressed={view === 'inspector'}><PanelRight size={15} aria-hidden /> Inspect</button>
      </div>
      <button className="code-large-layout code-inspector-toggle" type="button" aria-label="Toggle project inspector"
        aria-pressed={inspector} onClick={toggleInspector}><PanelRight size={17} aria-hidden /></button>
    </header>
  );
}
