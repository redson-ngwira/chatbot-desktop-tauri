import { Monitor, Plus } from 'lucide-react';
import type { SessionItem } from './data.ts';

export interface SessionTabsProps {
  sessions: SessionItem[];
  activeSessionId: string | null;
  onSelect(sessionId: string): void;
  onNew(): void;
}

/**
 * Centre appbar session tabs (Cursor screenshots 00_08_47): the active
 * chat is a raised pill with a monitor icon; other open chats sit muted
 * beside it, and "+" starts a new chat.
 */
export default function SessionTabs({ sessions, activeSessionId, onSelect, onNew }: SessionTabsProps) {
  return (
    <div className="cm-session-tabs" role="tablist" aria-label="Open chats">
      {sessions.map((session) => {
        const active = session.id === activeSessionId;
        return (
          <button
            key={session.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`cm-session-tab${active ? ' is-active' : ''}`}
            onClick={() => onSelect(session.id)}
          >
            {active ? <Monitor size={13} aria-hidden /> : null}
            <span className="cm-session-tab-title">{session.title}</span>
            {session.unread ? <span className="cm-unread-dot" aria-hidden="true" /> : null}
          </button>
        );
      })}
      <button
        type="button"
        className="cm-session-tab cm-session-tab--new"
        aria-label="New chat"
        title="New chat"
        onClick={onNew}
      >
        <Plus size={14} aria-hidden />
      </button>
    </div>
  );
}
