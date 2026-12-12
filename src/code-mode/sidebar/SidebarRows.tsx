// Sidebar repo/session rows (extracted from Sidebar.tsx for the
// file-size budget): remembered-repository rows whose hover actions
// call real host ops (new agent there, open in editor, forget), and
// session rows whose hover pin/archive actions are wired by the
// host only when real handlers are passed (never fake buttons).
// Action visibility is CSS-driven (`sidebar.css`): actions reveal on
// row hover AND on keyboard focus-within, so pin/delete stay reachable
// without a mouse.
import {
  LoaderCircle, Trash2, FolderOpen, Pin, PinOff, Plus, X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { SessionItem } from '../app/data.ts';
import type { ProjectInfo } from '../bridge/shapes/project.ts';
import { Button } from '../ui/index.ts';
import type { RepoGroup } from './model.ts';

function SessionStatusGlyph({ session }: { session: SessionItem }) {
  // Cursor's Agents Window status taxonomy: spinner while running,
  // orange dot while blocked on the user, blue dot for finished-but-
  // unread output, hollow circle when idle/viewed.
  if (session.status === 'running') {
    return (
      <span className="cm-session-spin" aria-hidden="true">
        <LoaderCircle size={12} aria-hidden="true" />
      </span>
    );
  }
  if (session.status === 'waiting') {
    return <span className="cm-session-dot cm-session-dot--waiting" aria-hidden="true" />;
  }
  if (session.unread) {
    return <span className="cm-session-dot cm-session-dot--unread" aria-hidden="true" />;
  }
  return <span className="cm-session-dot" aria-hidden="true" />;
}

function sessionStatusSuffix(session: SessionItem): string {
  if (session.status === 'running') return ' (running)';
  if (session.status === 'waiting') return ' (waiting for you)';
  if (session.unread) return ' (unread)';
  return '';
}

const rowButtonStyle = {
  display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0,
  background: 'transparent', border: 0, font: 'inherit', color: 'inherit',
  cursor: 'pointer', padding: 0, textAlign: 'left',
} as const;

/** One remembered-repository row: click selects it as the workspace; hover reveals real actions. */
export function RepoRow({
  project, selected, onSelect, onNewChatHere, onForget,
}: {
  project: ProjectInfo;
  selected: boolean;
  onSelect(): void;
  onNewChatHere(): void;
  onForget(): void;
}) {
  return (
    <div
      className="cm-repo-row"
      title={project.path}
      aria-current={selected ? 'true' : undefined}
    >
      <button type="button" style={rowButtonStyle} onClick={onSelect} aria-label={`Open ${project.name}`}>
        <FolderOpen size={14} aria-hidden="true" />
        <span className="cm-repo-row-label" style={selected ? { fontWeight: 600 } : undefined}>
          {project.name}
        </span>
      </button>
      <span className="cm-row-actions">
        <Button variant="ghost" size="icon" className="cm-sidebar-icon-btn"
          aria-label={`New agent in ${project.name}`} title="New agent here" onClick={onNewChatHere}>
          <Plus size={14} />
        </Button>
        <Button variant="ghost" size="icon" className="cm-sidebar-icon-btn"
          aria-label={`Forget ${project.name}`} title="Forget repository" onClick={onForget}>
          <X size={13} />
        </Button>
      </span>
    </div>
  );
}

/** One session row: click selects; hover reveals pin/archive when the host wires them. */
export function SessionRow({
  session, active, onSelect, onTogglePin, onArchive,
}: {
  session: SessionItem;
  active: boolean;
  onSelect(): void;
  onTogglePin?: () => void;
  onArchive?: () => void;
}) {
  const hasActions = onTogglePin !== undefined || onArchive !== undefined;
  return (
    <div
      className={`cm-session-row${active ? ' cm-session-row--active' : ''}`}
      title={session.root}
    >
      <button
        type="button"
        style={rowButtonStyle}
        aria-current={active ? 'true' : undefined}
        aria-label={`${session.title}${sessionStatusSuffix(session)}`}
        onClick={onSelect}
      >
        <SessionStatusGlyph session={session} />
        <span className="cm-session-title">{session.title}</span>
      </button>
      {hasActions ? (
        <span className="cm-row-actions">
          {onTogglePin ? (
            <Button variant="ghost" size="icon" className="cm-sidebar-icon-btn"
              aria-label={session.pinned ? `Unpin ${session.title}` : `Pin ${session.title}`}
              title={session.pinned ? 'Unpin' : 'Pin'} onClick={onTogglePin}>
              {session.pinned ? <PinOff size={13} /> : <Pin size={13} />}
            </Button>
          ) : null}
          {onArchive ? (
            <Button variant="ghost" size="icon" className="cm-sidebar-icon-btn"
              aria-label={`Delete ${session.title}`} title="Delete conversation" onClick={onArchive}>
              <Trash2 size={13} />
            </Button>
          ) : null}
        </span>
      ) : null}
      <span className="cm-session-time">{session.updatedLabel}</span>
    </div>
  );
}

/** Top-nav row (New Chat / Automations / Customize). */
export function NavRow({
  icon, label, active, onClick,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      className={`cm-nav-row${active ? ' cm-nav-row--active' : ''}`}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
    >
      <span className="cm-nav-row-icon" aria-hidden="true">{icon}</span>
      <span className="cm-nav-row-label">{label}</span>
    </button>
  );
}

const repoRowButtonStyle = {
  display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0,
  background: 'transparent', border: 0, font: 'inherit', color: 'inherit',
  cursor: 'pointer', padding: 0, textAlign: 'left',
} as const;

/**
 * One repository section: its row (remembered projects get the full
 * RepoRow actions; synthesised rows for forgotten roots get select +
 * new-agent) followed by its sessions indented underneath. An empty
 * remembered repo still shows its row.
 */
export function RepoGroupSection({
  group, selected, queryBlank, onSelectProject, onNewChatInProject,
  onForgetProject, onNewChatInGroup, renderSession,
}: {
  group: RepoGroup;
  selected: boolean;
  queryBlank: boolean;
  onSelectProject(project: ProjectInfo): void;
  onNewChatInProject(project: ProjectInfo): void;
  onForgetProject(project: ProjectInfo): void;
  onNewChatInGroup(path: string): void;
  renderSession(session: SessionItem): ReactNode;
}) {
  const project: ProjectInfo = { path: group.path, name: group.name };
  return (
    <div style={{ display: 'contents' }}>
      {group.remembered ? (
        <RepoRow
          project={project}
          selected={selected}
          onSelect={() => onSelectProject(project)}
          onNewChatHere={() => onNewChatInProject(project)}
          onForget={() => onForgetProject(project)}
        />
      ) : (
        <div className="cm-repo-row" title={group.path}>
          <button
            type="button"
            style={repoRowButtonStyle}
            aria-label={`Open ${group.name}`}
            onClick={() => onSelectProject(project)}
          >
            <FolderOpen size={14} aria-hidden="true" />
            <span className="cm-repo-row-label">{group.name}</span>
          </button>
          <span className="cm-row-actions">
            <Button variant="ghost" size="icon" className="cm-sidebar-icon-btn"
              aria-label={`New agent in ${group.name}`} title="New agent here"
              onClick={() => onNewChatInGroup(group.path)}>
              <Plus size={14} />
            </Button>
          </span>
        </div>
      )}
      {group.sessions.map(renderSession)}
      {queryBlank && group.sessions.length === 0 ? (
        <p className="cm-sidebar-empty">No agents yet.</p>
      ) : null}
    </div>
  );
}
