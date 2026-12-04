import { Check, Folder, FolderPlus, Library, Puzzle } from 'lucide-react';
import type { Attachment } from '../shared/types';
import WorkPicker from './work-composer/Picker';
import WorkFiles from './work-composer/Files';
import './work-composer/work-composer.css';

type Choice = { id: string; name: string };

export default function WorkComposerOptions({
  disabled,
  projectId,
  projects,
  onProject,
  onNewProject,
  files,
  onFile,
  onLibrary,
  onPlugins,
}: {
  disabled: boolean;
  projectId: string;
  projects?: Choice[];
  onProject: (id: string) => void;
  onNewProject: () => void;
  files: Attachment[];
  onFile: (file: Attachment) => void;
  onLibrary?: () => void;
  onPlugins?: () => void;
}) {
  const match = (name: string, query: string) =>
    name.toLowerCase().includes(query.trim().toLowerCase());
  return (
    <div className="work-context" role="group" aria-label="Work context">
      {projects && (
        <WorkPicker
          label={projects.find(({ id }) => id === projectId)?.name ?? 'Choose project'}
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
      {onPlugins && (
        <button type="button" className="work-picker-trigger" disabled={disabled} onClick={onPlugins}>
          <Puzzle size={15} aria-hidden /> Plugins
        </button>
      )}
    </div>
  );
}
