import { useState } from 'react';
import { ChevronDown, Folder, Plus, X } from 'lucide-react';
import { canPickFolder, requestFolder } from '../../shared/lib/folderPicker';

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
  const [picking, setPicking] = useState(false);
  const native = canPickFolder();

  function publish(nextFolders: string[], nextMode: 'default' | 'project-only') {
    onChange?.({ folders: nextFolders, memoryMode: nextMode });
  }

  function add(path: string) {
    const value = path.trim();
    if (!value || folders.includes(value)) return;
    const next = [...folders, value];
    setFolders(next);
    publish(next, memoryMode);
  }

  async function pick() {
    if (disabled || picking) return;
    setPicking(true);
    try {
      const path = await requestFolder();
      if (path) add(path);
    } finally {
      setPicking(false);
    }
  }

  return (
    <fieldset className="project-setup-fields" disabled={disabled || picking}>
      <legend>Memory</legend>
      {native && (
        <div className="project-source-section">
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
            <div className="project-picker-box">
              <span className="project-picker-label">
                Add a folder on this computer <ChevronDown size={14} />
              </span>
              <button type="button" onClick={() => void pick()} disabled={picking}>
                <Plus size={14} /> {picking ? 'Choosing…' : 'Add'}
              </button>
            </div>
          </div>
          <p className="field-help">
            Folders are read from this computer. Project folder persistence needs backend support.
          </p>
        </div>
      )}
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
