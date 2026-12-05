import type { Ref } from 'react';
import { CircleCheck, Files, GitCompare, Globe, Search, SquareTerminal } from 'lucide-react';
import type { Panel } from './workspaceLayout';

const tabs = [
  { id: 'files', label: 'Files', Icon: Files },
  { id: 'search', label: 'Search', Icon: Search },
  { id: 'review', label: 'Review', Icon: GitCompare },
  { id: 'checks', label: 'Trace', Icon: CircleCheck },
  { id: 'terminal', label: 'Terminal', Icon: SquareTerminal },
  { id: 'browser', label: 'Browser', Icon: Globe },
] as const;

export default function InspectorTabs({ panel, pending, reviewRef, onSelect }: {
  panel: Panel;
  pending: number;
  reviewRef: Ref<HTMLButtonElement>;
  onSelect: (panel: Panel) => void;
}) {
  return (
    <nav className="code-right-tabs" aria-label="Project panel">
      {tabs.map(({ id, label, Icon }) => (
        <button key={id} type="button" ref={id === 'review' ? reviewRef : undefined}
          aria-pressed={panel === id} className={panel === id ? 'is-active' : ''} onClick={() => onSelect(id)}>
          <Icon size={14} aria-hidden /> {label}
          {id === 'review' && pending > 0 && <span aria-label={`${pending} proposed files`}>{pending}</span>}
        </button>
      ))}
    </nav>
  );
}
