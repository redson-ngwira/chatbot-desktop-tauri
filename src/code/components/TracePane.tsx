import { useState } from 'react';
import ToolActivity from './ToolActivity';
import { actionState, type TaskAction } from '../taskActivity';
import type { LiveTool } from '../trace';

const filters = ['All tools', 'Commands', 'Failures'] as const;

export default function TracePane({ actions, live, restoredId, onOpenFile }: {
  actions: TaskAction[];
  live?: LiveTool;
  restoredId?: string;
  onOpenFile: (path: string) => void;
}) {
  const [filter, setFilter] = useState<(typeof filters)[number]>('All tools');
  const selected = actions.filter((action) => filter === 'All tools' ||
    (filter === 'Commands' ? action.kind === 'command' : ['failed', 'interrupted'].includes(actionState(action, live, restoredId))));
  return (
    <section className="code-checks-pane" aria-label="Tool trace">
      <h2>Tool trace</h2>
      <div className="code-trace-filters" role="group" aria-label="Filter tool activity">
        {filters.map((item) => <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}
      </div>
      {selected.length
        ? <ToolActivity actions={selected} live={live} restoredId={restoredId} onOpenFile={onOpenFile} />
        : <p>{actions.length ? 'No matching calls.' : 'Tool calls for this task will appear here.'}</p>}
    </section>
  );
}
