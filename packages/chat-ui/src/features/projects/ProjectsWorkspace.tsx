import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import { workspace } from '../../shared/graphql/workspace';
import { projectChanged, type ProjectDetails, type ProjectsState } from './state';
import ProjectEditor from './ProjectEditor';
import ProjectFiles from './ProjectFiles';
import ProjectComposer, { type ProjectStart } from './ProjectComposer';
import ProjectChats from './ProjectChats';
import ProjectDirectory from './ProjectDirectory';
import ProjectOutputs from './ProjectOutputs';
import './projects.css';
export default function ProjectsWorkspace({
  state,
  initialId,
  startCreating = false,
  userId,
  busy,
  onClose,
  onNew,
  onOpen,
}: {
  state: ProjectsState;
  initialId?: string;
  startCreating?: boolean;
  userId: string;
  busy: boolean;
  onClose: () => void;
  onNew: (id: string, input: ProjectStart) => boolean;
  onOpen: (id: string) => Promise<void>;
}) {
  const [id, setId] = useState(initialId ?? '');
  const [creating, setCreating] = useState(startCreating);
  const savedProject = useRef<ProjectDetails | null>(null);
  const [project, setProject] = useState<ProjectDetails | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'chats' | 'settings' | 'files'>('chats');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('recent');
  const [confirmation, setConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [working, setWorking] = useState(false);
  const locked = deleting || working;
  const blockClose = useCallback(() => {}, []);
  useEffect(() => {
    const controller = new AbortController();
    if (savedProject.current?.id === id) {
      setProject(savedProject.current);
      savedProject.current = null;
      setLoading(false);
      return;
    }
    setProject(null);
    setError('');
    setLoading(!!id);
    if (id)
      void workspace
        .project(id, controller.signal)
        .then((value) => {
          if (!controller.signal.aborted) {
            setProject(value);
            setLoading(false);
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) {
            setError(e.message);
            setLoading(false);
          }
        });
    return () => controller.abort();
  }, [id, version]);
  const back = () => {
    setId('');
    setCreating(false);
    setProject(null);
    setError('');
    setConfirmation('');
    setTab('chats');
  };
  const open = (next: string) => {
    setId(next);
    setTab('chats');
    setConfirmation('');
  };
  return (
    <Modal
      wide
      className={creating ? 'projects-modal project-create-modal' : 'projects-modal'}
      title={creating ? 'Create project' : (project?.name ?? (id ? 'Project' : 'Projects'))}
      onClose={locked ? blockClose : onClose}
    >
      <div className="projects-workspace">
        {id && !creating && (
          <button className="project-back" onClick={back} disabled={locked}>
            <ArrowLeft size={16} />
            All projects
          </button>
        )}
        {busy && (
          <p className="field-help">
            Finish or stop the active response before changing projects or opening another chat.
          </p>
        )}
        {creating ? (
          <ProjectEditor
            onWorking={setWorking}
            userId={userId}
            disabled={busy}
            onSaved={(saved) => {
              savedProject.current = saved;
              setCreating(false);
              open(saved.id);
            }}
          />
        ) : id ? (
          <>
            {loading && <p role="status">Opening project…</p>}
            {error && (
              <p className="form-error" role="alert">
                {error} <button onClick={() => setVersion((v) => v + 1)}>Reload project</button>
              </p>
            )}
            {project && (
              <>
                <p className="project-description">{project.description}</p>
                <ProjectComposer
                  key={project.id}
                  name={project.name}
                  disabled={busy || locked}
                  onStart={(input) => onNew(project.id, input)}
                  onSources={() => setTab('files')}
                />
                <nav className="project-tabs" aria-label="Project sections">
                  {(['chats', 'files', 'settings'] as const).map((value) => (
                    <button
                      key={value}
                      aria-current={tab === value ? 'page' : undefined}
                      onClick={() => setTab(value)}
                      disabled={locked}
                    >
                      {value === 'chats'
                        ? 'Chats'
                        : value === 'files'
                          ? `Sources (${project.files.length})`
                          : 'Instructions & settings'}
                    </button>
                  ))}
                </nav>
                {tab === 'chats' && (
                  <div className="project-chats-layout">
                    <ProjectChats key={project.id} id={project.id} busy={busy} onOpen={onOpen} />
                    <ProjectOutputs />
                  </div>
                )}
                {tab === 'files' && (
                  <ProjectFiles
                    onWorking={setWorking}
                    key={project.id}
                    project={project}
                    userId={userId}
                    disabled={busy}
                    onReload={() => setVersion((v) => v + 1)}
                  />
                )}
                {tab === 'settings' && (
                  <>
                    <ProjectEditor
                      onWorking={setWorking}
                      key={`${project.id}:${project.revision}`}
                      project={project}
                      userId={userId}
                      disabled={busy || locked}
                      onSaved={(saved) => {
                        setProject(saved);
                        setError('');
                      }}
                    />
                    <button
                      className="secondary-button"
                      disabled={locked}
                      onClick={() => setVersion((v) => v + 1)}
                    >
                      Reload saved project
                    </button>
                    <section className="project-danger">
                      <h3>Delete project</h3>
                      <p>
                        This removes the folder, instructions and file links. Chats and uploaded
                        files remain in your account.
                      </p>
                      <label>
                        Type DELETE PROJECT
                        <input
                          value={confirmation}
                          onChange={(e) => setConfirmation(e.target.value)}
                          disabled={busy || locked}
                        />
                      </label>
                      <button
                        className="danger-button"
                        disabled={busy || locked || confirmation !== 'DELETE PROJECT'}
                        onClick={() => {
                          setDeleting(true);
                          setError('');
                          void workspace
                            .deleteProject(project.id, confirmation)
                            .then(() => {
                              projectChanged({ userId, projectId: project.id, deleted: true });
                              back();
                            })
                            .catch((e) => setError(e.message))
                            .finally(() => setDeleting(false));
                        }}
                      >
                        {deleting ? 'Deleting…' : 'Delete project'}
                      </button>
                    </section>
                  </>
                )}
              </>
            )}
          </>
        ) : (
          <ProjectDirectory
            state={state}
            query={query}
            setQuery={setQuery}
            sort={sort}
            setSort={setSort}
            busy={busy}
            onCreate={() => setCreating(true)}
            onOpen={open}
            onEdit={(projectId) => {
              open(projectId);
              setTab('settings');
            }}
          />
        )}
      </div>
    </Modal>
  );
}
