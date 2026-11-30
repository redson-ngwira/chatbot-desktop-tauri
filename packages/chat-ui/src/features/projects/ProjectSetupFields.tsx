import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Folder, Monitor, Plus, X } from 'lucide-react';
import { canPickFolder, requestFolder } from '../../shared/lib/folderPicker';

export type ProjectSetup = {
  folders: string[];
  memoryMode: 'default' | 'project-only';
  icon?: string;
  color?: string;
};

const MEMORY = {
  default: {
    label: 'Default memory',
    detail: 'This project can access memory from outside chats, and vice versa.',
  },
  'project-only': {
    label: 'Project-only memory',
    detail: 'This project can only access its own memory. It is hidden from outside chats.',
  },
} as const;

export default function ProjectSetupFields({
  disabled,
  initial,
  onChange,
}: {
  disabled: boolean;
  initial?: ProjectSetup;
  onChange?: (setup: Partial<ProjectSetup>) => void;
}) {
  const [folders, setFolders] = useState<string[]>(initial?.folders ?? []);
  const [memoryMode, setMemoryMode] = useState<'default' | 'project-only'>(
    initial?.memoryMode ?? 'default',
  );
  const [picking, setPicking] = useState(false);
  const [folderMenu, setFolderMenu] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const folderRef = useRef<HTMLDivElement>(null);
  const memoryRef = useRef<HTMLDivElement>(null);
  const native = canPickFolder();

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!folderRef.current?.contains(target)) setFolderMenu(false);
      if (!memoryRef.current?.contains(target)) setMemoryOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFolderMenu(false);
        setMemoryOpen(false);
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);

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
    setFolderMenu(false);
    setPicking(true);
    try {
      const path = await requestFolder();
      if (path) add(path);
    } finally {
      setPicking(false);
    }
  }

  return (
    <div className="project-setup-fields">
      {native && (
        <div className="project-source-section" ref={folderRef}>
          <div className="project-source-head">
            <span className="project-field-label">Source folders</span>
            <span className="project-source-origin">
              <Monitor size={14} /> This computer
            </span>
          </div>
          <div className="project-source-list">
            {folders.map((folder) => (
              <div className="project-source-row" key={folder}>
                <Folder size={15} /> <span>{folder}</span>
                <button
                  type="button"
                  aria-label={`Remove ${folder}`}
                  disabled={disabled}
                  onClick={() => {
                    const next = folders.filter((item) => item !== folder);
                    setFolders(next);
                    publish(next, memoryMode);
                  }}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
            {folders.length === 0 ? (
              <div className="project-picker-box">
                <button
                  type="button"
                  className="project-source-select"
                  disabled={disabled}
                  onClick={() => setFolderMenu(!folderMenu)}
                >
                  Add a folder on this computer <ChevronDown size={14} />
                </button>
                {folderMenu && (
                  <div className="project-source-menu">
                    <button type="button" onClick={() => void pick()}>
                      <Monitor size={14} /> This computer <Check size={13} />
                    </button>
                    <button type="button" disabled>
                      Remote devices
                    </button>
                    <p>No connected remotes</p>
                    <button type="button" disabled>
                      <Plus size={13} /> Add remote
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  className="project-source-add"
                  disabled={disabled || picking}
                  onClick={() => void pick()}
                >
                  <Plus size={14} /> {picking ? 'Choosing…' : 'Add'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="project-source-add-row"
                disabled={disabled || picking}
                onClick={() => void pick()}
              >
                <Plus size={14} /> {picking ? 'Choosing…' : 'Add folder'}
              </button>
            )}
          </div>
        </div>
      )}
      <p className="project-info-note">
        Projects keep chats, files, and custom instructions in one place. Use them for ongoing work,
        or just to keep things tidy.
      </p>
      <div className="project-memory-select" ref={memoryRef}>
        <button type="button" disabled={disabled} onClick={() => setMemoryOpen(!memoryOpen)}>
          {MEMORY[memoryMode].label} <ChevronDown size={14} />
        </button>
        {memoryOpen && (
          <div className="project-memory-menu">
            {(['default', 'project-only'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setMemoryMode(mode);
                  publish(folders, mode);
                  setMemoryOpen(false);
                }}
              >
                <strong>{MEMORY[mode].label}</strong>
                <small>{MEMORY[mode].detail}</small>
                {memoryMode === mode && <Check size={14} />}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
