import { FileCode2, Plus, X } from 'lucide-react';
import type { EditorTab } from '../types';

interface Props {
  tabs: EditorTab[];
  active: string;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
  onFilter: () => void;
}

export default function CodeTabs({ tabs, active, onSelect, onClose, onFilter }: Props) {
  return (
    <div className="code-tabs">
      {tabs.map((tab) => (
        <button
          key={tab.path}
          className={`code-tab${tab.path === active ? ' is-active' : ''}`}
          onClick={() => onSelect(tab.path)}
        >
          <FileCode2 size={14} /> <span>{tab.label}</span>
          <span
            role="button"
            tabIndex={-1}
            aria-label={`Close ${tab.label}`}
            className="code-tab-close"
            onClick={(event) => {
              event.stopPropagation();
              onClose(tab.path);
            }}
          >
            <X size={12} />
          </span>
        </button>
      ))}
      <button className="code-tab-add" onClick={onFilter} aria-label="Find a file">
        <Plus size={14} />
      </button>
    </div>
  );
}
