import { useState } from 'react';
import { ChevronRight, File } from 'lucide-react';
import type { ChatMessage } from '../app/data.ts';
import DiffBlock from './DiffBlock.tsx';
import { WorkerPatchReview } from './WorkerPatchReview.tsx';
import { countDiffStat, parseStat } from './diffStat.ts';
import { searchToolRows } from './searchMatches.ts';
import { deriveToolCallState, type ToolCallState } from './toolCallState.ts';
import { highlightLines, tokClassName } from '../panes/codeHighlight.ts';
import './toolCall.css';

type ToolMessage = Extract<ChatMessage, { kind: 'tool' }>;

/** Host empty-result spellings (dispatch.rs / search.rs) render as
 * Cursor's muted "No files found" card, not raw parentheticals. */
function isEmptyResult(detail: string): boolean {
  const text = detail.trim();
  return text === '(no matches)' || text === '(no matches in scanned files)' || text === '(empty folder)';
}

/** Settled rows are plain text; only non-done states get a word. */
const STATE_LABEL: Partial<Record<ToolCallState, string>> = {
  queued: 'Queued',
  failed: 'Failed',
  cancelled: 'Cancelled',
  approval: 'Waiting for approval',
};

/**
 * Expanded detail for one tool inside an activity group (the group's
 * header line carries verb + targets; this renders only the payload:
 * diff, read content, search hits, or plain detail). Standalone use
 * keeps the old self-expanding behavior: failed rows open by default.
 */
export default function ToolRow({
  message,
  running = false,
  pendingApproval = false,
  heading = false,
  expanded,
  onOpenFile,
  onOpenSession,
}: {
  message: ToolMessage;
  /** Latest tool row while the session is sending (MessageList-derived). */
  running?: boolean;
  /** This row's callId is the host pending approval (ChatSurface-derived). */
  pendingApproval?: boolean;
  /** Show a small verb+target heading (multi-tool groups). */
  heading?: boolean;
  /** Detail visibility when controlled by the parent group; undefined = self-managed. */
  expanded?: boolean;
  onOpenFile?: (path: string, line?: number) => void;
  onOpenSession?: (id: string) => void;
}) {
  const state = deriveToolCallState(message, { running, pendingApproval });
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = expanded ?? userOpen ?? state === 'failed';
  const stat = parseStat(countDiffStat(message.diff) ?? message.stat);
  const expandable = Boolean(
    message.detail || message.files || (message.diff && message.diff.length > 0),
  );
  const stateLabel = STATE_LABEL[state];
  const childId = message.name === 'task'
    ? /^subagent (new-chat-\d+) /.exec(message.detail ?? '')?.[1] : undefined;
  const workerReview = childId
    ? /^subagent new-chat-\d+ [^\n]*? worktree ([a-f0-9-]+)\./.exec(message.detail ?? '')?.[1]
    : undefined;
  const searchRows = open && state === 'done' && message.detail && onOpenFile
    ? searchToolRows(message.name, message.detail) : null;
  const showToggle = expanded === undefined && expandable;

  return (
    <div className="cm-tool-detail-block" data-state={state}>
      {heading ? (
        <div className="cm-tool-detail-head">
          <span className="cm-activity-verb">{message.verb}</span>
          {message.name && ['read_file', 'read_document', 'write_file', 'edit_file'].includes(message.name) && onOpenFile ? (
            <button
              type="button"
              className="cm-activity-path"
              title={message.target}
              onClick={() => onOpenFile(message.target)}
            >
              {message.target}
            </button>
          ) : (
            <span className="cm-tool-detail-target">{message.target}</span>
          )}
          {stat?.add ? <span className="cm-tool-stat-add">{stat.add}</span> : null}
          {stat?.del ? <span className="cm-tool-stat-del">{stat.del}</span> : null}
          {stateLabel ? (
            <span className="cm-tool-state-label" data-state={state}>{stateLabel}</span>
          ) : null}
          {childId && onOpenSession ? (
            <button type="button" className="cm-tool-open-session"
              onClick={() => onOpenSession(childId)}>
              Open subagent
            </button>
          ) : null}
          {showToggle ? (
            <button type="button" className="cm-tool-detail-toggle"
              aria-expanded={open} aria-label={open ? 'Collapse details' : 'Show details'}
              onClick={() => setUserOpen(!open)}>
              <ChevronRight size={13} className="cm-tool-chevron" data-open={open || undefined} aria-hidden />
            </button>
          ) : null}
        </div>
      ) : null}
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
        ) : isEmptyResult(message.detail) ? (
          <div className="cm-tool-files"><div className="cm-tool-empty">No files found</div></div>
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
