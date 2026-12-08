import { useState } from 'react';
import { ChevronRight, File } from 'lucide-react';
import type { ChatMessage } from '../app/data.ts';
import DiffBlock from './DiffBlock.tsx';
import { parseStat } from './diffStat.ts';

type ToolMessage = Extract<ChatMessage, { kind: 'tool' }>;

export default function ToolRow({ message }: { message: ToolMessage }) {
  const [open, setOpen] = useState(false);
  const stat = parseStat(message.stat);
  const expandable = Boolean(
    message.detail || message.files || (message.diff && message.diff.length > 0),
  );

  return (
    <div>
      <button
        type="button"
        className="cm-tool-row"
        data-verb={message.verb}
        data-expandable={expandable || undefined}
        aria-expanded={expandable ? open : undefined}
        onClick={expandable ? () => setOpen((v) => !v) : undefined}
      >
        <span className="cm-tool-verb">{message.verb}</span>
        <span className="cm-tool-target">{message.target}</span>
        {stat?.add ? <span className="cm-tool-stat-add">{stat.add}</span> : null}
        {stat?.del ? <span className="cm-tool-stat-del">{stat.del}</span> : null}
        {expandable ? (
          <ChevronRight size={13} className="cm-tool-chevron" data-open={open || undefined} aria-hidden />
        ) : null}
      </button>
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
      {open && message.detail ? (
        message.files && message.files.length > 0 ? null : (
          <div className="cm-tool-detail">{message.detail}</div>
        )
      ) : null}
      {open && message.diff && message.diff.length > 0 ? <DiffBlock lines={message.diff} /> : null}
    </div>
  );
}
