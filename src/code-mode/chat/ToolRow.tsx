import { useState } from 'react';
import {
  ArrowUpRight, Ban, Check, ChevronRight, Clock, File, LoaderCircle, ShieldAlert, XCircle,
  type LucideIcon,
} from 'lucide-react';
import type { ChatMessage } from '../app/data.ts';
import DiffBlock from './DiffBlock.tsx';
import { WorkerPatchReview } from './WorkerPatchReview.tsx';
import { countDiffStat, parseStat } from './diffStat.ts';
import { toolDirectoryPath, toolFilePath } from './turnChanges.ts';
import { searchToolRows } from './searchMatches.ts';
import { deriveToolCallState, isPastTenseVerb, type ToolCallState } from './toolCallState.ts';
import { highlightLines, tokClassName } from '../panes/codeHighlight.ts';
import './toolCall.css';

type ToolMessage = Extract<ChatMessage, { kind: 'tool' }>;

const STATE_ICON: Partial<Record<ToolCallState, LucideIcon>> = {
  queued: Clock,
  running: LoaderCircle,
  done: Check,
  failed: XCircle,
  cancelled: Ban,
  approval: ShieldAlert,
};

const STATE_LABEL: Partial<Record<ToolCallState, string>> = {
  queued: 'Queued',
  running: 'Running',
  failed: 'Failed',
  cancelled: 'Cancelled',
  approval: 'Waiting for approval',
};

/**
 * Named tool-call card (verb + target + stat), six-state per
 * UI-SPEC. State derives only from present fields
 * (toolCallState.ts): done/unknown rows stay one-line narration,
 * failed rows open expanded with their detail, and the
 * queued/running/cancelled/approval looks appear only when the
 * stat or caller facts evidence them.
 */
export default function ToolRow({
  message,
  running = false,
  pendingApproval = false,
  onOpenFile,
  onOpenDirectory,
  onOpenSession,
}: {
  message: ToolMessage;
  /** Latest tool row while the session is sending (MessageList-derived). */
  running?: boolean;
  /** This row's callId is the host pending approval (ChatSurface-derived). */
  pendingApproval?: boolean;
  onOpenFile?: (path: string, line?: number) => void;
  onOpenDirectory?: (path: string) => void;
  onOpenSession?: (id: string) => void;
}) {
  const state = deriveToolCallState(message, { running, pendingApproval });
  // Failed rows open by default (including rows that settle into
  // failed via a host upsert); an explicit toggle wins afterwards.
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? state === 'failed';
  const stat = parseStat(countDiffStat(message.diff) ?? message.stat);
  const expandable = Boolean(
    message.detail || message.files || (message.diff && message.diff.length > 0),
  );
  const StateIcon = STATE_ICON[state];
  const stateLabel = STATE_LABEL[state];
  const folder = state === 'done' ? toolDirectoryPath(message) : undefined;
  const path = folder ?? (state === 'done' ? toolFilePath(message) : undefined);
  const openTarget = folder ? onOpenDirectory : onOpenFile;
  const Header = expandable ? 'button' : 'div';
  const childId = message.name === 'task'
    ? /^subagent (new-chat-\d+) /.exec(message.detail ?? '')?.[1] : undefined;
  const workerReview = childId
    ? /^subagent new-chat-\d+ [^\n]*? worktree ([a-f0-9-]+)\./.exec(message.detail ?? '')?.[1]
    : undefined;
  const searchRows = open && state === 'done' && message.detail && onOpenFile
    ? searchToolRows(message.name, message.detail) : null;

  return (
    <div
      className="cm-tool-card"
      data-state={state}
      data-past={isPastTenseVerb(message.verb) || undefined}
    >
      <div className="cm-tool-heading">
      <Header
        type={expandable ? 'button' : undefined}
        className="cm-tool-row"
        data-verb={message.verb}
        data-state={state}
        data-expandable={expandable || undefined}
        aria-expanded={expandable ? open : undefined}
        aria-label={stateLabel ? `${message.verb} ${message.target} — ${stateLabel}` : undefined}
        onClick={expandable ? () => setUserOpen(!open) : undefined}
      >
        {StateIcon ? (
          <span className="cm-tool-state-icon" data-state={state} aria-hidden>
            <StateIcon size={13} aria-hidden />
          </span>
        ) : null}
        <span className="cm-tool-verb">{message.verb}</span>
        <span className="cm-tool-target">{message.target}</span>
        {stat?.add ? <span className="cm-tool-stat-add">{stat.add}</span> : null}
        {stat?.del ? <span className="cm-tool-stat-del">{stat.del}</span> : null}
        {stateLabel ? (
          <span className="cm-tool-state-label" data-state={state}>{stateLabel}</span>
        ) : null}
        {expandable ? (
          <ChevronRight size={13} className="cm-tool-chevron" data-open={open || undefined} aria-hidden />
        ) : null}
      </Header>
      {path && openTarget ? (
        <button type="button" className="cm-tool-open-file" onClick={() => openTarget(path)}
          title={`Open ${path}`} aria-label={`Open ${path}`}>
          <ArrowUpRight size={14} aria-hidden />
        </button>
      ) : childId && onOpenSession ? (
        <button type="button" className="cm-tool-open-file" onClick={() => onOpenSession(childId)}
          title="Open subagent conversation" aria-label="Open subagent conversation">
          <ArrowUpRight size={14} aria-hidden />
        </button>
      ) : null}
      </div>
      {workerReview ? <WorkerPatchReview reviewId={workerReview} /> : null}
      {open && message.files && message.files.length > 0 ? (
        <div className="cm-tool-files">
          <ul className="cm-tool-files-list">
            {message.files.map((file) => (
              <li key={file} className="cm-tool-files-row">
                <File size={13} className="cm-tool-files-icon" aria-hidden />
                <span>{file}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {searchRows && onOpenFile ? (
        <ul className="cm-tool-search-results" aria-label="Search matches">
          {searchRows.map(({ text, hit }, index) => (
            <li key={index}>
              {hit ? (
                <button type="button" onClick={() => onOpenFile(hit.path, hit.line)}>
                  <span className="cm-tool-search-location">{hit.path}:{hit.line}:{hit.column}</span>
                  <span className="cm-tool-search-excerpt">{hit.excerpt}</span>
                </button>
              ) : <span className="cm-tool-search-note">{text}</span>}
            </li>
          ))}
        </ul>
      ) : open && message.detail ? (
        message.name === 'read_file' ? (
          <ReadDetail detail={message.detail} path={message.target} argsJson={message.argsJson} />
        ) : (
          <div className="cm-tool-detail" data-state={state}>{message.detail}</div>
        )
      ) : null}
      {open && message.diff && message.diff.length > 0 ? (
        <DiffBlock lines={message.diff} path={message.target} />
      ) : null}
    </div>
  );
}

const READ_MAX_LINES = 120;

/** File content from a read_file result: syntax-highlighted lines
 * with gutter numbers (Cursor renders reads as code, not raw text). */
function ReadDetail({ detail, path, argsJson }: {
  detail: string;
  path: string;
  argsJson?: string;
}) {
  let startLine = 1;
  try {
    const args = argsJson ? JSON.parse(argsJson) as { start_line?: unknown; startLine?: unknown } : null;
    const raw = args?.start_line ?? args?.startLine;
    if (typeof raw === 'number' && raw > 0) startLine = raw;
  } catch { /* default to line 1 */ }
  const allLines = detail.split('\n');
  const shown = allLines.slice(0, READ_MAX_LINES);
  const highlighted = highlightLines(shown.join('\n'), path);
  return (
    <div className="cm-tool-read" aria-label={`Content of ${path}`}>
      {shown.map((line, i) => (
        <div key={i} className="rp-line">
          <span className="rp-gutter">{startLine + i}</span>
          <span>{(highlighted[i] ?? []).map((tok, ti) => (
            <span key={ti} className={tokClassName(tok)}>{tok.text}</span>
          ))}{line === '' ? ' ' : null}</span>
        </div>
      ))}
      {allLines.length > shown.length ? (
        <p className="cm-tool-read-more">+{allLines.length - shown.length} more lines</p>
      ) : null}
    </div>
  );
}
