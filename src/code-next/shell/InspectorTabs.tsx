import type { Ref } from 'react';
import { CircleCheck, Files, GitCompare, Globe, Search, SquareTerminal } from 'lucide-react';

/**
 * Inspector panes. The `checks` id is retained from the old Panel union;
 * its label is "Trace".
 */
export type InspectorPanel = 'files' | 'search' | 'review' | 'checks' | 'terminal' | 'browser';

/** Alias matching the old shell's type name. */
export type Panel = InspectorPanel;

export interface InspectorTabsProps {
  panel: InspectorPanel;
  onSelect: (panel: InspectorPanel) => void;
  /** Number of proposed (unapplied) files; shown as a badge on Review. */
  pendingChanges: number;
  /** Optional ref forwarded to the Review tab button (focus management). */
  reviewRef?: Ref<HTMLButtonElement>;
}

const tabs = [
  { id: 'files', label: 'Files', Icon: Files },
  { id: 'search', label: 'Search', Icon: Search },
  { id: 'review', label: 'Review', Icon: GitCompare },
  { id: 'checks', label: 'Trace', Icon: CircleCheck },
  { id: 'terminal', label: 'Terminal', Icon: SquareTerminal },
  { id: 'browser', label: 'Browser', Icon: Globe },
] as const;

export default function InspectorTabs({ panel, onSelect, pendingChanges, reviewRef }: InspectorTabsProps) {
  const pending = Number.isFinite(pendingChanges) ? Math.max(0, Math.trunc(pendingChanges)) : 0;

  return (
    <nav className="cn-inspector-tabs" aria-label="Project panel">
      {tabs.map(({ id, label, Icon }) => {
        const active = panel === id;
        const showBadge = id === 'review' && pending > 0;
        return (
          <button
            key={id}
            type="button"
            ref={id === 'review' ? reviewRef : undefined}
            aria-pressed={active}
            aria-label={showBadge ? `${label}, ${pending} proposed files` : undefined}
            className={active ? 'cn-inspector-tab cn-is-active' : 'cn-inspector-tab'}
            onClick={() => onSelect(id)}
          >
            <Icon size={14} aria-hidden /> {label}
            {showBadge && (
              <span className="cn-inspector-tab-badge" aria-hidden="true">{pending}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
