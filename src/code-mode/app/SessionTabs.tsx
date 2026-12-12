import { LoaderCircle, Monitor, Plus } from 'lucide-react';
import type { SessionItem } from './data.ts';

export interface SessionTabsProps {
  sessions: SessionItem[];
  activeSessionId: string | null;
  onSelect(sessionId: string): void;
  onNew(): void;
  /** Session currently being renamed from the overflow menu. */
  editingId?: string | null;
  onRenameCommit?: (sessionId: string, title: string) => void;
  onRenameCancel?: () => void;
}

/**
 * Centre appbar session tabs (Cursor screenshots 00_08_47): the active
 * chat is a raised pill with a monitor icon; other open chats sit muted
 * beside it, and "+" starts a new chat.
 */
export default function SessionTabs({
  sessions, activeSessionId, onSelect, onNew, editingId, onRenameCommit, onRenameCancel,
}: SessionTabsProps) {
  // Screenshots show a single raised pill for the active chat (plus
  // "+" and occasional subagent pills); other sessions live in the
  // sidebar, not as appbar tabs (23_04_00 / 00_42_27).
  const visible = sessions.filter((s) => s.id === activeSessionId);
  return (
    <div className="cm-session-tabs" role="tablist" aria-label="Open chats">
      {visible.map((session) => {
        const active = session.id === activeSessionId;
        if (editingId === session.id) {
          const commit = (value: string) => {
            if (value.trim() !== '') onRenameCommit?.(session.id, value);
            else onRenameCancel?.();
          };
          return (
            <span key={session.id} className="cm-session-tab is-active" role="tab" aria-selected={active}>
              <input
                className="cm-session-tab-rename"
                aria-label="Rename chat"
                defaultValue={session.title}
                autoFocus
                onFocus={(event) => event.currentTarget.select()}
                onClick={(event) => event.stopPropagation()}
                onBlur={(event) => commit(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') commit(event.currentTarget.value);
                  if (event.key === 'Escape') onRenameCancel?.();
                }}
              />
            </span>
          );
        }
        return (
          <button
            key={session.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`cm-session-tab${active ? ' is-active' : ''}`}
            onClick={() => onSelect(session.id)}
          >
            <span className="cm-session-tab-title">{session.title}</span>
            {session.status === 'running' ? (
              <span className="cm-session-spin" aria-hidden="true"><LoaderCircle size={12} aria-hidden /></span>
            ) : session.status === 'waiting' ? (
              <span className="cm-session-dot cm-session-dot--waiting" aria-hidden="true" />
            ) : active ? <Monitor size={13} aria-hidden /> : null}
            {session.status !== 'running' && session.status !== 'waiting' && session.unread
              ? <span className="cm-unread-dot" aria-hidden="true" /> : null}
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
