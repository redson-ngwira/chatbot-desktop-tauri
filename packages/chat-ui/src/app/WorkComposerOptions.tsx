import {
  ArrowUpRight,
  Check,
  Cloud,
  Folder,
  FolderPlus,
  Library,
  ListChecks,
  Puzzle,
} from 'lucide-react';
import type { Attachment } from '../shared/types';
import WorkPicker from './work-composer/Picker';
import WorkFiles from './work-composer/Files';
import './work-composer/work-composer.css';

type Choice = { id: string; name: string };

export function WorkApproval({
  review,
  onReview,
  disabled,
}: {
  review: boolean;
  onReview: (review: boolean) => void;
  disabled: boolean;
}) {
  return (
    <WorkPicker
      label={review ? 'Review plan' : 'Approvals'}
      icon={<ListChecks size={15} />}
      disabled={disabled}
    >
      {(_, close) => (
        <button
          className="work-picker-footer"
          type="button"
          role="switch"
          aria-checked={review}
          onClick={() => {
            onReview(!review);
            close();
          }}
        >
          Review a plan before starting {review && <Check size={14} />}
        </button>
      )}
    </WorkPicker>
  );
}

export default function WorkComposerOptions({
  disabled,
  projectId,
  projects,
  onProject,
  onNewProject,
  files,
  onFile,
  onLibrary,
  apps,
  selectedApps,
  onApp,
  onApps,
}: {
  disabled: boolean;
  projectId: string;
  projects?: Choice[];
  onProject: (id: string) => void;
  onNewProject: () => void;
  files: Attachment[];
  onFile: (file: Attachment) => void;
  onLibrary?: () => void;
  apps?: Choice[];
  selectedApps: string[];
  onApp: (id: string) => void;
  onApps: () => void;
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
      {onLibrary && (
        <WorkPicker
          label="Files"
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
      {apps && (
        <WorkPicker
          label="Apps"
          icon={<Puzzle size={15} />}
          disabled={disabled}
          placeholder="Search apps"
        >
          {(query, close) => (
            <>
              <div className="work-picker-list">
                {apps
                  .filter(({ name }) => match(name, query))
                  .map(({ id, name }) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selectedApps.includes(id)}
                      onClick={() => onApp(id)}
                    >
                      <Puzzle size={15} />
                      <span>{name}</span>
                      {selectedApps.includes(id) && <Check size={14} />}
                    </button>
                  ))}
                {!apps.length && <p>No connected apps yet.</p>}
              </div>
              <button
                className="work-picker-footer"
                type="button"
                onClick={() => {
                  close();
                  onApps();
                }}
              >
                Connect apps <ArrowUpRight size={14} />
              </button>
            </>
          )}
        </WorkPicker>
      )}
      <span
        className="work-context-location"
        title="Runs in the cloud"
        aria-label="Runs in the cloud"
      >
        <Cloud size={15} aria-hidden />
      </span>
    </div>
  );
}
