import type { ReactNode } from 'react';
import {
  ChevronRight,
  Circle,
  FileCode2,
  FileSearch,
  Folder,
  PencilLine,
  SquareTerminal,
} from 'lucide-react';
import {
  COMMAND_TOOL_NAMES,
  STATUS_ICONS,
  STATUS_LABELS,
  actionDuration,
  argumentsText,
  prettyName,
  type TraceAction,
  type TraceActionOutput,
} from './traceActions';

function outputBlocks(action: TraceAction): ReactNode {
  const blocks: ReactNode[] = [];

  if (typeof action.output === 'string') {
    blocks.push(
      <pre key="output" aria-label="Tool output">
        {action.output || 'No output.'}
      </pre>,
    );
    return blocks;
  }

  const structured: TraceActionOutput = {
    stdout: action.output?.stdout ?? action.stdout ?? action.liveOutput?.stdout,
    stderr: action.output?.stderr ?? action.stderr ?? action.liveOutput?.stderr,
  };
  if (structured.stdout) {
    blocks.push(
      <pre key="stdout" aria-label="Live standard output">
        {structured.stdout}
      </pre>,
    );
  }
  if (structured.stderr) {
    blocks.push(
      <pre key="stderr" aria-label="Live standard error">
        {structured.stderr}
      </pre>,
    );
  }
  return blocks;
}

export function TraceRow({
  action,
  onOpenFile,
}: {
  action: TraceAction;
  onOpenFile?: (path: string) => void;
}) {
  const status = action.status;
  const statusLabel = STATUS_LABELS[status] ?? status;
  const StatusIcon = STATUS_ICONS[status] ?? Circle;
  const KindIcon =
    action.kind === 'command' || COMMAND_TOOL_NAMES.has(action.name)
      ? SquareTerminal
      : action.kind === 'edit'
        ? PencilLine
        : action.name === 'list_files'
          ? Folder
          : action.kind === 'read'
            ? FileSearch
            : Circle;

  const timing = actionDuration(action);
  const statusText =
    (status === 'succeeded' || status === 'complete') && timing ? timing : statusLabel;
  const label = action.label ?? prettyName(action.name);
  const canOpen = Boolean(action.path && onOpenFile && action.name !== 'list_files');
  const openByDefault = status === 'failed' || status === 'interrupted';

  return (
    <li className={`cn-trace__row is-${status}`} data-state={status}>
      <details open={openByDefault ? true : undefined}>
        <summary>
          <span className="cn-trace__kind">
            <KindIcon size={14} aria-hidden />
            <ChevronRight size={14} aria-hidden />
          </span>
          <span
            className="cn-trace__label"
            title={[label, action.summary].filter(Boolean).join(' ')}
          >
            {label}
            {action.summary && <code>{action.summary}</code>}
          </span>
          <span className="cn-trace__status" aria-label={statusLabel}>
            <StatusIcon size={13} aria-hidden />
            <span>{statusText}</span>
          </span>
        </summary>
        <div className="cn-trace__detail">
          {(action.scope || canOpen) && (
            <div className="cn-trace__meta">
              {action.scope && (
                <span>
                  Working directory <code>{action.scope}</code>
                </span>
              )}
              {canOpen && action.path && onOpenFile && (
                <button
                  type="button"
                  className="cn-btn cn-btn--sm"
                  onClick={() => onOpenFile(action.path as string)}
                >
                  <FileCode2 size={13} aria-hidden /> Open file
                </button>
              )}
            </div>
          )}
          {outputBlocks(action)}
          {action.arguments && (
            <details className="cn-trace__arguments">
              <summary>Tool arguments · {action.name}</summary>
              <pre>{argumentsText(action.arguments)}</pre>
            </details>
          )}
        </div>
      </details>
    </li>
  );
}
