// Collapsed run of consecutive tool rows (Cursor "Explored N files"
// summary rows): one-line summary by default, expandable to the
// individual tool cards when the user wants the detail.
import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ToolChatMessage } from './messageListModel.ts';
import './toolCall.css';

export default function ToolRunGroup({ label, children }: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="cm-tool-group">
      <button type="button" className="cm-tool-group-row" aria-expanded={open}
        onClick={() => setOpen((v) => !v)}>
        <ChevronRight size={13} className="cm-tool-chevron" data-open={open || undefined} aria-hidden />
        <span>{label}</span>
      </button>
      {open ? <div className="cm-tool-group-body">{children}</div> : null}
    </div>
  );
}

export type { ToolChatMessage };
