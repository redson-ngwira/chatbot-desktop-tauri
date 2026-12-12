// One Cursor activity line for a same-category run of tools:
// progressive verb while live ("Exploring"), past tense once settled
// ("Explored"), targets inline as file chips / mono command chips,
// diff totals at the end, and a chevron that expands the individual
// tool details. Failed groups start expanded so errors stay visible.
import { useState, type ReactNode } from 'react';
import { ChevronRight, LoaderCircle } from 'lucide-react';
import type { MessageListItem } from './messageListModel.ts';
import { FileTypeIcon } from './fileTypeIcon.tsx';
import './toolCall.css';

type ActivityItem = Extract<MessageListItem, { kind: 'activity' }>;

export default function ToolRunGroup({
  item, running = false, onOpenFile, onOpenDirectory, children,
}: {
  item: ActivityItem;
  /** Caller-known live state (latest tool while its session sends). */
  running?: boolean;
  onOpenFile?: (path: string, line?: number) => void;
  onOpenDirectory?: (path: string) => void;
  children: ReactNode;
}) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const live = running || item.running;
  const open = userOpen ?? item.failed;
  const expandable = item.tools.length > 1
    || item.tools.some((t) => t.detail || t.files?.length || t.diff?.length);
  const label = `${live ? item.verbProgressive : item.verb} ${item.targets.map((t) => t.text).join(', ')}`;

  return (
    <div
      className="cm-activity"
      data-category={item.category}
      data-running={live || undefined}
      data-failed={item.failed || undefined}
    >
      <div
        className="cm-activity-row"
        data-expandable={expandable || undefined}
        onClick={expandable ? () => setUserOpen(!open) : undefined}
        aria-label={label}
      >
        {live ? (
          <span className="cm-activity-spinner" aria-hidden="true">
            <LoaderCircle size={11} aria-hidden />
          </span>
        ) : null}
        <span className="cm-activity-verb">{live ? item.verbProgressive : item.verb}</span>
        <span className="cm-activity-targets">
          {item.targets.map((target, i) => (
            <span key={`${target.text}-${i}`} className="cm-activity-target">
              {i > 0 ? <span className="cm-activity-sep" aria-hidden="true">, </span> : null}
              {target.kind === 'file' && (onOpenFile || onOpenDirectory) ? (
                <button
                  type="button"
                  className="cm-activity-chip"
                  title={target.text}
                  onClick={(event) => {
                    event.stopPropagation();
                    const name = (target.tool.name ?? '').toLowerCase();
                    if ((name === 'list_files' || name === 'glob') && onOpenDirectory) onOpenDirectory(target.text);
                    else onOpenFile?.(target.text);
                  }}
                >
                  <FileTypeIcon path={target.text} />
                  <span>{target.text}</span>
                </button>
              ) : target.kind === 'file' ? (
                <span className="cm-activity-chip cm-activity-chip--static">
                  <FileTypeIcon path={target.text} />
                  <span>{target.text}</span>
                </span>
              ) : target.kind === 'command' ? (
                <code className="cm-activity-command" title={target.text}>{target.text}</code>
              ) : (
                <span>{target.text}</span>
              )}
            </span>
          ))}
        </span>
        {item.statAdd > 0 ? <span className="cm-tool-stat-add">+{item.statAdd}</span> : null}
        {item.statDel > 0 ? <span className="cm-tool-stat-del">-{item.statDel}</span> : null}
        {item.failed ? <span className="cm-activity-failed">Failed</span> : null}
        {expandable ? (
          <button
            type="button"
            className="cm-activity-chevron-btn"
            aria-expanded={open}
            aria-label={open ? 'Collapse details' : 'Show details'}
            onClick={(event) => { event.stopPropagation(); setUserOpen(!open); }}
          >
            <ChevronRight size={13} className="cm-tool-chevron" data-open={open || undefined} aria-hidden />
          </button>
        ) : null}
      </div>
      {open ? <div className="cm-activity-body">{children}</div> : null}
    </div>
  );
}

export type { ActivityItem };
