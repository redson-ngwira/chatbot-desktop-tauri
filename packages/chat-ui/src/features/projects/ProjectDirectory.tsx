import { Folder, Monitor, Pencil, Pin, Plus } from 'lucide-react';
import type { ProjectsState } from './state';

export default function ProjectDirectory({
  state,
  query,
  setQuery,
  sort,
  setSort,
  busy,
  onCreate,
  onOpen,
  onEdit,
  onPin,
}: {
  state: ProjectsState;
  query: string;
  setQuery: (v: string) => void;
  sort: string;
  setSort: (v: string) => void;
  busy: boolean;
  onCreate: () => void;
  onOpen: (id: string) => void;
  onEdit?: (id: string) => void;
  onPin?: (id: string) => void;
}) {
  const items = state.items
    .filter((p) =>
      (p.name + ' ' + p.description).toLocaleLowerCase().includes(query.toLocaleLowerCase()),
    )
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b.updatedAt - a.updatedAt));
  return (
    <>
      <div className="project-toolbar">
        <input
          aria-label="Search projects"
          placeholder="Search projects"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select aria-label="Updated" value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="recent">Updated</option>
          <option value="name">Name</option>
        </select>
        <button className="primary-button" disabled={busy || state.items.length >= 100} onClick={onCreate}>
          <Plus size={16} /> Create
        </button>
      </div>
      {state.loading && <p role="status">Loading projects…</p>}
      {state.error && (
        <p className="form-error" role="alert">
          {state.error} <button onClick={state.reload}>Retry</button>
        </p>
      )}
      <div className="project-table" role="table" aria-label="Projects">
        <div className="project-table-head" role="row">
          <span role="columnheader">Name</span>
          <span role="columnheader">Updated</span>
          <span role="columnheader" aria-label="Actions" />
        </div>
        {items.map((project) => (
          <div className="project-table-row" role="row" key={project.id}>
            <button role="cell" onClick={() => onOpen(project.id)}>
              <Folder size={17} className={`project-color-${project.color}`} />
              <span>{project.name}</span>
              <span title="Local project" aria-label="Local project">
                <Monitor size={13} />
              </span>
            </button>
            <time role="cell" dateTime={new Date(project.updatedAt).toISOString()}>
              {new Date(project.updatedAt).toLocaleDateString()}
            </time>
            <span role="cell" className="project-table-actions">
              <button
                aria-label={`Pin ${project.name}`}
                title={onPin ? 'Pin project' : 'Pinning needs backend support'}
                disabled={!onPin}
                onClick={() => onPin?.(project.id)}
              >
                <Pin size={15} />
              </button>
              <button
                aria-label={`Edit ${project.name}`}
                title={onEdit ? 'Edit project' : 'Editing needs backend support'}
                disabled={!onEdit}
                onClick={() => onEdit?.(project.id)}
              >
                <Pencil size={15} />
              </button>
            </span>
          </div>
        ))}
      </div>
      {!state.loading && !state.error && !items.length && (
        <div className="projects-empty">
          <Folder size={36} />
          <h3>{query ? 'No matching projects' : 'Looking to start a project?'}</h3>
          <p>Keep related chats, instructions and reference files together.</p>
        </div>
      )}
    </>
  );
}
