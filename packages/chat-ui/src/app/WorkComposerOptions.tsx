import { Check, Folder, FolderPlus, Library, ListChecks } from 'lucide-react';
import type { Attachment } from '../shared/types';
import WorkPicker from './work-composer/Picker';
import Sources from './work-composer/Sources';
import type { ProjectSourcesState } from './work-composer/useProjectSources';
import WorkFiles from './work-composer/Files';
import './work-composer/work-composer.css';

type Choice = { id: string; name: string };

export default function WorkComposerOptions({
  disabled,
  projectId,
  projects,
  sources,
  onProject,
  onNewProject,
  files,
  onFile,
  onLibrary,
  reviewPlan,
  onReviewPlan,
}: {
  disabled: boolean;
  projectId: string;
  projects?: Choice[];
  sources: ProjectSourcesState;
  onProject: (id: string) => void;
  onNewProject: () => void;
  files: Attachment[];
  onFile: (file: Attachment) => void;
  onLibrary?: () => void;
  reviewPlan: boolean;
  onReviewPlan: (enabled: boolean) => void;
}) {
  const match = (name: string, query: string) =>
    name.toLowerCase().includes(query.trim().toLowerCase());
  return (
    <div className="work-context" role="group" aria-label="Work context">
      {projects && (
        <WorkPicker
          label={projects.find(({ id }) => id === projectId)?.name ?? 'Project'}
          icon={<Folder size={15} />}
          disabled={disabled}
          placeholder="Search projects"
        >
          {(query, close) => (
            <>
              <button
                className="work-picker-footer"
                type="button"
                onClick={() => {
                  close();
                  onNewProject();
                }}
              >
                <FolderPlus size={15} /> New project
              </button>
              <div className="work-picker-list">
                {projectId && (
                  <button
                    type="button"
                    onClick={() => {
                      onProject('');
                      close();
                    }}
                  >
                    No project
                  </button>
                )}
                {!projects.some(({ name }) => match(name, query)) && (
                  <p role="status">{query.trim() ? 'No matching projects.' : 'No projects yet.'}</p>
                )}
                {projects
                  .filter(({ name }) => match(name, query))
                  .map(({ id, name }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        onProject(id);
                        close();
                      }}
                    >
                      <Folder size={15} />
                      <span>{name}</span>
                      {projectId === id && <Check size={14} />}
                    </button>
                  ))}
              </div>
            </>
          )}
        </WorkPicker>
      )}
      <Sources key={projectId} state={sources} disabled={disabled} />
      {onLibrary && (
        <WorkPicker
          label={files.length ? 'Files · ' + files.length : 'Files'}
          icon={<Library size={15} />}
          disabled={disabled}
          placeholder="Search Library"
        >
          {(query, close) => (
            <WorkFiles
              search={query}
              selected={files}
              attach={(file) => {
                close();
                onFile(file);
              }}
              browse={() => {
                close();
                onLibrary();
              }}
            />
          )}
        </WorkPicker>
      )}
      <button
        type="button"
        className="work-picker-trigger work-review-plan"
        aria-pressed={reviewPlan}
        aria-label="Review plan first"
        title="Pause before starting so you can review and change the plan"
        disabled={disabled}
        onClick={() => onReviewPlan(!reviewPlan)}
      >
        {reviewPlan ? <Check size={15} aria-hidden /> : <ListChecks size={15} aria-hidden />}
        <span>{reviewPlan ? 'Review before starting' : 'Review plan first'}</span>
      </button>
    </div>
  );
}
