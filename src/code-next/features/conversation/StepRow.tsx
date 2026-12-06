import type { ReactNode } from 'react';
import {
  formatDurationMs,
  formatToolArguments,
  type Step,
  type ToolResultItem,
  type ToolStep,
  type ToolStepStatus,
} from './steps';

/**
 * Row for one grouped conversation step (`see steps.ts`).
 *
 * Deliberately dependency-free: text is rendered as plain pre-wrapped text
 * unless the caller supplies `renderText` (e.g. a markdown renderer owned by
 * the integrating shell). Tool arguments/output live in native collapsible
 * `<details>`; failed and interrupted rows start open and carry
 * `is-failed` / `is-interrupted` classes plus `data-status` for the styles
 * slice to target.
 */

export interface StepRowProps {
  step: Step;
  /** Optional DOM id (Timeline sets `code-step-{index}` on its wrapper). */
  id?: string;
  /** Render assistant text; defaults to plain text. User text is always plain. */
  renderText?: (text: string) => ReactNode;
  /** When given, tool rows for a file path offer an “Open file” button. */
  onOpenFile?: (path: string) => void;
}

const toolStatusLabels: Record<ToolStepStatus, string> = {
  preparing: 'Preparing',
  approval: 'Approval needed',
  running: 'Running',
  queued: 'Queued',
  succeeded: 'Done',
  failed: 'Failed',
  skipped: 'Skipped',
  interrupted: 'Interrupted',
};

const stepStatusLabels: Record<Step['status'], string> = {
  complete: '',
  failed: 'Failed',
  interrupted: 'Interrupted',
  skipped: 'Skipped',
  pending: 'Pending',
};

function ToolStepRow({
  tool,
  onOpenFile,
}: {
  tool: ToolStep;
  onOpenFile?: (path: string) => void;
}) {
  const { call, result, scope, path } = tool;
  const timing = formatDurationMs(tool.durationMs);
  const statusText =
    tool.status === 'succeeded' && timing ? timing : toolStatusLabels[tool.status];
  const canOpen = Boolean(path && onOpenFile && call.name !== 'list_files');
  return (
    <li className={`code-next-tool is-${tool.status}`} data-state={tool.status}>
      <details open={tool.status === 'failed' || tool.status === 'interrupted' ? true : undefined}>
        <summary>
          <span className="code-next-tool-label" title={[tool.label, tool.summary].filter(Boolean).join(' ')}>
            {tool.label}
            {tool.summary && <code> {tool.summary}</code>}
          </span>
          <span className="code-next-tool-status" aria-label={toolStatusLabels[tool.status]}>
            {statusText}
          </span>
        </summary>
        <div className="code-next-tool-detail">
          {(scope || canOpen) && (
            <div className="code-next-tool-meta">
              {scope && (
                <span>
                  Working directory <code>{scope}</code>
                </span>
              )}
              {canOpen && path && onOpenFile && (
                <button type="button" onClick={() => onOpenFile(path)}>
                  Open file
                </button>
              )}
            </div>
          )}
          {result ? (
            <pre aria-label="Tool output">{result.content || 'No output.'}</pre>
          ) : (
            <>
              {tool.liveOutput?.stdout && (
                <pre aria-label="Live standard output">{tool.liveOutput.stdout}</pre>
              )}
              {tool.liveOutput?.stderr && (
                <pre aria-label="Live standard error">{tool.liveOutput.stderr}</pre>
              )}
            </>
          )}
          <details className="code-next-tool-arguments">
            <summary>Tool arguments · {call.name}</summary>
            <pre>{formatToolArguments(call.arguments)}</pre>
          </details>
        </div>
      </details>
    </li>
  );
}

function ToolResultRow({ result }: { result: ToolResultItem }) {
  const label =
    result.status === 'failed'
      ? 'Local tool failed'
      : result.status === 'interrupted'
        ? 'Local tool interrupted'
        : result.status === 'skipped'
          ? 'Local tool skipped'
          : 'Local tool result';
  const duration = formatDurationMs(result.durationMs);
  return (
    <li className={`code-next-tool is-${result.status}`} data-state={result.status}>
      <details open={result.status === 'failed' || result.status === 'interrupted' ? true : undefined}>
        <summary>
          <span className="code-next-tool-label">{label}</span>
          {duration && <span className="code-next-tool-status">{duration}</span>}
        </summary>
        <pre aria-label="Tool output">{result.content || 'No output.'}</pre>
      </details>
    </li>
  );
}

export function StepRow({ step, id, renderText, onOpenFile }: StepRowProps) {
  const duration = formatDurationMs(step.durationMs);
  const heading = step.kind === 'user' ? 'You' : step.kind === 'assistant' ? 'Redchats' : 'Tool results';
  const classes = [
    'code-next-step',
    `code-next-step-${step.kind}`,
    step.status === 'failed' ? 'is-failed' : '',
    step.status === 'interrupted' ? 'is-interrupted' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article id={id} className={classes} data-kind={step.kind} data-status={step.status}>
      <div className="code-next-step-head">
        <strong>{heading}</strong>
        {step.status !== 'complete' && (
          <span className="code-next-step-status">{stepStatusLabels[step.status]}</span>
        )}
        {duration && <span className="code-next-step-duration">{duration}</span>}
      </div>

      {step.kind === 'user' && step.text && (
        <p className="code-next-step-text">{step.text}</p>
      )}

      {step.kind === 'assistant' && step.text && (
        <>
          {renderText ? (
            renderText(step.text)
          ) : (
            <p className="code-next-step-text">{step.text}</p>
          )}
        </>
      )}

      {step.kind === 'assistant' && step.tools.length > 0 && (
        <ul className="code-next-tool-list" aria-label="Tool calls">
          {step.tools.map((tool) => (
            <ToolStepRow key={tool.key} tool={tool} onOpenFile={onOpenFile} />
          ))}
        </ul>
      )}

      {step.kind === 'tool-group' && (
        <ul className="code-next-tool-list" aria-label="Tool results">
          {step.results.map((result) => (
            <ToolResultRow key={result.key} result={result} />
          ))}
        </ul>
      )}
    </article>
  );
}

export default StepRow;
