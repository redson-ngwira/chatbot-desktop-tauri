import { Folder, Plus } from 'lucide-react';
import type { ProjectsState } from './state';
import './projects.css';
export default function ProjectsSidebar({
  state,
  onOpen,
  onCreate,
}: {
  state: ProjectsState;
  onOpen: (id?: string) => void;
  onCreate: () => void;
}) {
  return (
    <section className="projects-sidebar" aria-label="Projects">
      <div className="projects-sidebar-heading">
        <button onClick={() => onOpen()}>Projects</button>
        <button
          className="icon-button"
          onClick={onCreate}
          aria-label="New project"
          title="New project"
        >
          <Plus size={16} strokeWidth={1.7} />
        </button>
      </div>
      {!state.items.length && !state.error && (
        <button className="project-shortcut project-create" onClick={onCreate}>
          <Plus size={18} strokeWidth={1.7} />
          <span>New project</span>
        </button>
      )}
      {state.items.slice(0, 6).map((project) => (
        <button className="project-shortcut" key={project.id} onClick={() => onOpen(project.id)}>
          <Folder size={14} className={`project-color-${project.color}`} />
          <span>{project.name}</span>
        </button>
      ))}
      {state.error && (
        <button className="project-shortcut" onClick={state.reload}>
          Couldn’t load projects · Retry
        </button>
      )}
    </section>
  );
}
