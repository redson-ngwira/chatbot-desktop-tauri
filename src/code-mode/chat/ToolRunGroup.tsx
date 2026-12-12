// One rollup line per tool run between assistant segments, exactly
// as the Cursor screenshots show it: plain text clauses —
// "Explored 1 search, ran 1 command" settled, "Edited 2 files +48"
// for edits — with the live clause naming the running tool
// specifically ("Running Inspect workspace contents"). No icons,
// no chips, no card chrome; a chevron appears when the run expands
// to its individual tool rows. Failed runs start expanded.
import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { activityPartLabel, type ActivityPart, type MessageListItem } from './messageListModel.ts';
import './toolCall.css';

type ActivityItem = Extract<MessageListItem, { kind: 'activity' }>;

const partLabel = activityPartLabel;

export default function ToolRunGroup({
  item, running = false, children,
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
  const lastTool = item.tools[item.tools.length - 1];
  const livePartOf = (part: ActivityPart): boolean =>
    live && !!lastTool && part.tools.includes(lastTool);
  const label = item.parts
    .map((part, i) => partLabel(part, livePartOf(part), i === 0))
    .join(', ');
  const statText = [
    item.statAdd > 0 ? `+${item.statAdd}` : '',
    item.statDel > 0 ? `-${item.statDel}` : '',
  ].filter(Boolean).join(' ');

  const row = (
    <>
      {item.parts.map((part, i) => (
        <span key={`${part.category}-${i}`}>
          {i > 0 ? ', ' : ''}
          <span className="cm-activity-verb">{partLabel(part, livePartOf(part), i === 0)}</span>
          {part.category === 'edit' && part.statAdd > 0 ? <span className="cm-tool-stat-add"> +{part.statAdd}</span> : null}
          {part.category === 'edit' && part.statDel > 0 ? <span className="cm-tool-stat-del"> -{part.statDel}</span> : null}
        </span>
      ))}
      {item.parts.every((p) => p.category !== 'edit') && statText ? (
        <>
          {' '}
          <span className="cm-tool-stat-add">{item.statAdd > 0 ? `+${item.statAdd}` : ''}</span>
          {item.statDel > 0 ? <span className="cm-tool-stat-del">-{item.statDel}</span> : null}
        </>
      ) : null}
      {expandable ? (
        <ChevronDown size={13} className="cm-activity-chev" data-open={open || undefined} aria-hidden />
      ) : null}
    </>
  );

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
            {row}
          </button>
        ) : (
          row
        )}
      </div>
      {open ? <div className="cm-activity-body">{children}</div> : null}
    </div>
  );
}

export type { ActivityItem };
