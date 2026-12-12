// One activity line for a same-category run of tools, exactly as
// the Cursor screenshots show it: plain text — verb, then targets
// inline (file paths, commands, queries as plain words), diff
// totals for edits. No icons, no chips, no card chrome. The verb
// is progressive while live and past tense once settled; clicking
// the line expands the individual tool details. Failed groups
// start expanded so errors stay visible.
import { useState, type ReactNode } from 'react';
import type { MessageListItem } from './messageListModel.ts';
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
      <div className="cm-activity-row" data-expandable={expandable || undefined} aria-label={label}>
        {expandable ? (
          <button
            type="button"
            className="cm-activity-verb-btn"
            aria-expanded={open}
            onClick={() => setUserOpen(!open)}
          >
            {live ? item.verbProgressive : item.verb}
          </button>
        ) : (
          <span className="cm-activity-verb">{live ? item.verbProgressive : item.verb}</span>
        )}
        <span className="cm-activity-targets">
          {item.targets.map((target, i) => (
            <span key={`${target.text}-${i}`} className="cm-activity-target">
              {i > 0 ? ', ' : ''}
              {target.kind === 'file' && (onOpenFile || onOpenDirectory) ? (
                <button
                  type="button"
                  className="cm-activity-path"
                  title={target.text}
                  onClick={() => {
                    const name = (target.tool.name ?? '').toLowerCase();
                    const path = target.path ?? target.text;
                    if ((name === 'list_files' || name === 'glob') && onOpenDirectory) onOpenDirectory(path);
                    else onOpenFile?.(path);
                  }}
                >
                  {target.text}
                </button>
              ) : target.kind === 'command' ? (
                <span className="cm-activity-command">{target.text}</span>
              ) : (
                <span>{target.text}</span>
              )}
            </span>
          ))}
        </span>
        {item.statAdd > 0 ? <span className="cm-tool-stat-add">+{item.statAdd}</span> : null}
        {item.statDel > 0 ? <span className="cm-tool-stat-del">-{item.statDel}</span> : null}
      </div>
      {open ? <div className="cm-activity-body">{children}</div> : null}
    </div>
  );
}

export type { ActivityItem };
