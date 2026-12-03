import { Check, Circle, CircleAlert, FileCode2, SquareTerminal } from 'lucide-react';
import type { TaskAction } from '../taskActivity';

interface Props {
  actions: TaskAction[];
  onOpenFile?: (path: string) => void;
}

export default function ToolActivity({ actions, onOpenFile }: Props) {
  const failed = actions.filter((action) => action.result?.failed).length;
  return (
    <details className="code-tool-batch" open={failed ? true : undefined}>
      <summary>
        <SquareTerminal size={14} aria-hidden />
        {actions.length === 1 ? actions[0].label : `${actions.length} tool actions`}
        {failed > 0 && <span>{failed} unsuccessful</span>}
      </summary>
      <ul>
        {actions.map(({ call, label, result, kind, path }) => (
          <li key={call.id}>
            <details className={result?.failed ? 'is-failed' : undefined}>
              <summary>
                {result ? (result.failed ? <CircleAlert size={13} aria-hidden /> : <Check size={13} aria-hidden />)
                  : <Circle size={13} aria-hidden />}
                <span>{label}</span>
                <small>{result ? (result.failed ? 'Unsuccessful' : 'Completed') : 'Pending'}</small>
              </summary>
              {path && onOpenFile && (kind === 'read' || kind === 'edit') && call.name !== 'list_files' && (
                <button type="button" onClick={() => onOpenFile(path)}>
                  <FileCode2 size={13} aria-hidden /> Open file
                </button>
              )}
              {result && <pre>{result.content}</pre>}
            </details>
          </li>
        ))}
      </ul>
    </details>
  );
}
