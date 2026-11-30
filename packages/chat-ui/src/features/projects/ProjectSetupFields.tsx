import { useState } from 'react';
import { Folder, Plus, X } from 'lucide-react';

export type ProjectSetup = {
  folders: string[];
  memoryMode: 'default' | 'project-only';
};

export default function ProjectSetupFields({
  disabled,
  initial,
  onChange,
}: {
  disabled: boolean;
  initial?: ProjectSetup;
  onChange?: (setup: ProjectSetup) => void;
}) {
  const [folders, setFolders] = useState<string[]>(initial?.folders ?? []);
  const [memoryMode, setMemoryMode] = useState<'default' | 'project-only'>(
    initial?.memoryMode ?? 'default',
  );
  const [draft, setDraft] = useState('');

  function publish(nextFolders: string[], nextMode: 'default' | 'project-only') {
    onChange?.({ folders: nextFolders, memoryMode: nextMode });
  }

  function addFolder() {
    const value = draft.trim();
    if (!value || folders.includes(value)) return;
    const next = [...folders, value];
    setFolders(next);
    setDraft('');
    publish(next, memoryMode);
  }

  return (
    <fieldset className="project-setup-fields" disabled={disabled}>
      <legend>Source folders</legend>
      <div className="project-source-folders">
        {folders.map((folder) => (
          <span key={folder}>
            <Folder size={14} /> {folder}
            <button
              type="button"
              aria-label={`Remove ${folder}`}
              onClick={() => {
                const next = folders.filter((item) => item !== folder);
                setFolders(next);
                publish(next, memoryMode);
              }}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        <label>
          <input
            aria-label="Add a source folder"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addFolder();
              }
            }}
            placeholder="Add a folder path"
          />
          <button type="button" onClick={addFolder} aria-label="Add folder">
            <Plus size={14} />
          </button>
        </label>
      </div>
      <p className="field-help">
        Local folder access needs the desktop host and backend project-folder support.
      </p>
      <legend>Memory</legend>
      <div className="project-memory-modes">
        <label>
          <input
            type="radio"
            name="project-memory-mode"
            checked={memoryMode === 'default'}
            onChange={() => {
              setMemoryMode('default');
              publish(folders, 'default');
            }}
          />
          <span>
            <strong>Default memory</strong>
            <small>Project chats can use memory from outside this project, and vice versa.</small>
          </span>
        </label>
        <label>
          <input
            type="radio"
            name="project-memory-mode"
            checked={memoryMode === 'project-only'}
            onChange={() => {
              setMemoryMode('project-only');
              publish(folders, 'project-only');
            }}
          />
          <span>
            <strong>Project-only memory</strong>
            <small>This project uses only its own chats and files. Stored separately.</small>
          </span>
        </label>
      </div>
    </fieldset>
  );
}
