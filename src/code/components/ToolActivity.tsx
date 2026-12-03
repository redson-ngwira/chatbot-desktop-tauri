import { Check, ChevronRight, Circle, CircleAlert, FileCode2, FileSearch, Folder, History, PencilLine, Shield, SquareTerminal, X } from 'lucide-react';
import { actionState, type TaskAction } from '../taskActivity';
import type { LiveTool } from '../trace';

const labels = {
  preparing: 'Preparing', approval: 'Approval needed', running: 'Running', queued: 'Queued',
  succeeded: 'Done', failed: 'Failed', skipped: 'Skipped', interrupted: 'Interrupted',
};
const icons = { preparing: History, approval: Shield, running: Circle, queued: Circle,
  succeeded: Check, failed: CircleAlert, skipped: X, interrupted: History };

interface Props {
  actions: TaskAction[];
  live?: LiveTool;
  restoredId?: string;
  onOpenFile?: (path: string) => void;
}

function argumentsText(source: string) {
  try { return JSON.stringify(JSON.parse(source), null, 2); }
  catch { return source; }
}

function ToolRow({ action, live, restoredId, onOpenFile }: Omit<Props, 'actions'> & { action: TaskAction }) {
  const { call, label, result, kind, path, scope, summary } = action;
  const status = actionState(action, live, restoredId);
  const StatusIcon = icons[status];
  const ToolIcon = kind === 'command' ? SquareTerminal : kind === 'edit' ? PencilLine
    : call.name === 'list_files' ? Folder : kind === 'read' ? FileSearch : Circle;
  const elapsed = result?.trace?.durationMs;
  const timing = elapsed === undefined || !Number.isFinite(elapsed)
    ? undefined : elapsed < 1000 ? `${elapsed} ms` : `${(elapsed / 1000).toFixed(1)}s`;
  const output = !result && live?.callId === call.id ? live.output : undefined;
  return (
    <li className="code-trace-row" data-state={status}>
      <details>
        <summary>
          <span className="code-trace-kind"><ToolIcon size={14} aria-hidden /><ChevronRight size={14} aria-hidden /></span>
          <span className="code-trace-label" title={[label, summary].filter(Boolean).join(' ')}>
            {label}{summary && <code>{summary}</code>}
          </span>
          <span className="code-trace-status" aria-label={labels[status]}>
            <StatusIcon size={13} aria-hidden />
            <span>{status === 'succeeded' && timing ? timing : labels[status]}</span>
          </span>
        </summary>
        <div className="code-trace-detail">
          {(scope || (path && onOpenFile && call.name !== 'list_files')) && <div className="code-trace-meta">
            {scope && <span>Working directory <code>{scope}</code></span>}
            {path && onOpenFile && call.name !== 'list_files' && <button type="button" onClick={() => onOpenFile(path)}>
              <FileCode2 size={13} aria-hidden /> Open file
            </button>}
          </div>}
          {result && <pre aria-label="Tool output">{result.content || 'No output.'}</pre>}
          {output?.stdout && <pre aria-label="Live standard output">{output.stdout}</pre>}
          {output?.stderr && <pre aria-label="Live standard error">{output.stderr}</pre>}
          <details className="code-trace-arguments">
            <summary>Tool arguments · {call.name}</summary>
            <pre>{argumentsText(call.arguments)}</pre>
          </details>
        </div>
      </details>
    </li>
  );
}

export default function ToolActivity({ actions, live, restoredId, onOpenFile }: Props) {
  return (
    <ul className="code-trace" aria-label="Tool calls">
      {actions.map((action) => <ToolRow key={action.key} action={action} live={live} restoredId={restoredId} onOpenFile={onOpenFile} />)}
    </ul>
  );
}
