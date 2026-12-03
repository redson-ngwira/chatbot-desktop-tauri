import { ArrowLeftRight, ChevronDown, Folder, FolderOpen, Plus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { SavedProject } from '../hooks/useSavedProjects';

interface Props {
  project: string;
  projectRoot: string;
  projects: SavedProject[];
  projectError?: string;
  onReopenProject: (id: string) => Promise<void>;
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
  projectRoot,
  projects,
  projectError,
  onReopenProject,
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
  const [query, setQuery] = useState('');
  const [folded, setFolded] = useState('');
  const [expanded, setExpanded] = useState('');
  const find = query.trim().toLowerCase();
  const visibleTasks = tasks.filter((task) => !find || task.title.toLowerCase().includes(find));
  const shownTasks = expanded === projectRoot || find ? visibleTasks : visibleTasks.slice(0, 6);
  const listed = projects.filter((entry) => entry.path === projectRoot || !find || entry.name.toLowerCase().includes(find));
  const rows = projectRoot && !listed.some((entry) => entry.path === projectRoot)
    ? [{ id: projectRoot, name: project, path: projectRoot }, ...listed] : listed;
  return (
    <aside className="code-sidebar" aria-label="Code workspace">
      <div className="code-sidebar-head">
        <strong>{local ? 'Local Code' : 'Code workspace'}</strong>
      </div>
      <div className="code-nav">
        <button type="button" disabled={busy} onClick={onOpenFolder}>
          <FolderOpen size={16} aria-hidden /> Open project folder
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
      <section className="code-task-history" aria-label="Projects and coding tasks">
        <h2 className="code-side-label">Projects</h2>
        {projectError && <p role="status">{projectError}</p>}
        {rows.length > 0 && <input className="code-project-filter" type="search" aria-label="Filter projects and tasks"
          placeholder="Filter projects or tasks" value={query} onChange={(event) => setQuery(event.target.value)} />}
        {rows.map((entry) => {
          const selected = entry.path === projectRoot;
          const open = selected && folded !== projectRoot;
          return <div className="code-project-group" key={entry.id}>
            <div className="code-project-heading">
              <button type="button" aria-expanded={selected ? open : undefined} aria-current={selected ? 'location' : undefined}
                title={entry.path} disabled={!selected && busy}
                onClick={() => selected ? setFolded(open ? projectRoot : '') : void onReopenProject(entry.id)}>
                {selected ? <ChevronDown size={14} aria-hidden data-folded={!open || undefined} /> : <Folder size={14} aria-hidden />}
                <span>{entry.name}</span>
              </button>
              {selected && <button type="button" title="New coding task" aria-label={`New coding task in ${entry.name}`}
                disabled={busy || !ready} onClick={() => { setFolded(''); onNewChat(); }}><Plus size={15} aria-hidden /></button>}
            </div>
            {open && <ul aria-label={`Tasks in ${entry.name}`}>
              {shownTasks.map((task) => (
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
              {shownTasks.length < visibleTasks.length && <li><button type="button" className="code-session"
                onClick={() => setExpanded(projectRoot)}>Show {visibleTasks.length - shownTasks.length} more</button></li>}
            </ul>}
          </div>;
        })}
      </section>
    </aside>
  );
}
