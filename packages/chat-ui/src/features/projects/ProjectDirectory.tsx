import { Folder, Plus } from 'lucide-react';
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
}: {
  state: ProjectsState;
  query: string;
  setQuery: (v: string) => void;
  sort: string;
  setSort: (v: string) => void;
  busy: boolean;
  onCreate: () => void;
  onOpen: (id: string) => void;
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
          placeholder="Search your projects"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select aria-label="Sort projects" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="recent">Recently updated</option>
          <option value="name">Name</option>
        </select>
        <button
          className="primary-button"
          disabled={busy || state.items.length >= 100}
          onClick={onCreate}
        >
          <Plus size={16} />
          New project
        </button>
      </div>
      {state.loading && <p role="status">Loading projects…</p>}
      {state.error && (
        <p className="form-error" role="alert">
          {state.error} <button onClick={state.reload}>Retry</button>
        </p>
      )}
      {!state.loading && !state.error && !items.length && (
        <div className="projects-empty">
          <Folder size={36} />
          <h3>{query ? 'No matching projects' : 'Looking to start a project?'}</h3>
          <p>Keep related chats, instructions and reference files together.</p>
        </div>
      )}
      <div className="project-grid">
        {items.map((p) => (
          <button className="project-card" key={p.id} onClick={() => onOpen(p.id)}>
            <Folder size={22} className={`project-color-${p.color}`} />
            <strong>{p.name}</strong>
            <p>{p.description || 'Add context and start a conversation.'}</p>
            <small>
              {p.conversationCount} chats · {p.fileCount} files
            </small>
          </button>
        ))}
      </div>
      <p className="field-help">Private to your account · Up to 100 projects</p>
    </>
  );
}
