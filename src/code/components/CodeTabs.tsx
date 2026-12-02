import { FileCode2, Search, X } from 'lucide-react';
import type { EditorTab } from '../types';

interface Props {
  tabs: EditorTab[];
  active: string;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
  isDirty: (path: string) => boolean;
  onFind: () => void;
  canFind: boolean;
  disabled: boolean;
}

export default function CodeTabs({
  tabs,
  active,
  onSelect,
  onClose,
  isDirty,
  onFind,
  canFind,
  disabled,
}: Props) {
  return (
    <div className="code-tabs" role="group" aria-label="Open files">
      {tabs.map((tab) => (
        <div key={tab.path} className={`code-tab${tab.path === active ? ' is-active' : ''}`}>
          <button
            type="button"
            aria-current={tab.path === active ? 'true' : undefined}
            disabled={disabled}
            title={tab.path}
            onClick={() => onSelect(tab.path)}
          >
            <FileCode2 size={14} aria-hidden /> <span>{tab.label}</span>
            {isDirty(tab.path) && (
              <span className="code-tab-unsaved" aria-label="Unsaved edits">
                ●
              </span>
            )}
          </button>
          <button
            type="button"
            aria-label={`Close ${tab.path}`}
            className="code-tab-close"
            disabled={disabled}
            onClick={() => onClose(tab.path)}
          >
            <X size={12} aria-hidden />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="code-tab-add"
        onClick={onFind}
        disabled={!canFind || disabled}
        aria-label="Find a project file"
      >
        <Search size={15} aria-hidden />
      </button>
    </div>
  );
}
