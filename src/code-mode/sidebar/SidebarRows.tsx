// Sidebar repo/session rows (extracted from Sidebar.tsx for the
// file-size budget): remembered-repository rows whose hover actions
// call real host ops (new agent there, open in editor, forget), and
// session rows whose hover pin/archive actions are wired by the
// host only when real handlers are passed (never fake buttons).
// Action visibility is CSS-driven (`sidebar.css`): actions reveal on
// row hover AND on keyboard focus-within, so pin/delete stay reachable
// without a mouse.
import {
  Archive, ArrowUpRight, FolderOpen, Pin, PinOff, Plus, Sparkles, X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { SessionItem } from '../app/data.ts';
import type { ProjectInfo } from '../bridge/shapes/project.ts';
import { Button } from '../ui/index.ts';
import type { RepoGroup } from './model.ts';

function SessionStatusGlyph({ session }: { session: SessionItem }) {
  // Screenshot glyphs (23_04_00 / 00_13_06): a running agent carries the
  // sparkle mark; idle sessions carry a small hollow circle. Unread is
  // the separate orange dot rendered beside the title.
  if (session.status === 'running') {
    return <Sparkles size={12} className="cm-session-glyph" aria-hidden="true" />;
  }
  return <span className="cm-session-dot" aria-hidden="true" />;
}

const rowButtonStyle = {
  display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0,
  background: 'transparent', border: 0, font: 'inherit', color: 'inherit',
  cursor: 'pointer', padding: 0, textAlign: 'left',
} as const;

/** One remembered-repository row: click selects it as the workspace; hover reveals real actions. */
export function RepoRow({
  project, selected, canOpen, onSelect, onNewChatHere, onForget, onOpenInEditor,
}: {
  project: ProjectInfo;
  selected: boolean;
  canOpen: boolean;
  onSelect(): void;
  onNewChatHere(): void;
  onForget(): void;
  onOpenInEditor(): void;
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
          aria-label={`Open ${project.name} in editor`} title="Open in editor"
          disabled={!canOpen} onClick={onOpenInEditor}>
          <ArrowUpRight size={13} />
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
        aria-label={session.unread ? `${session.title} (unread)` : session.title}
        onClick={onSelect}
      >
        <SessionStatusGlyph session={session} />
        <span className="cm-session-title">{session.title}</span>
        {session.unread && (
          <>
            <span className="cm-unread-dot" aria-hidden="true" />
            <span className="cm-sr-only">(unread)</span>
          </>
        )}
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
              aria-label={`Archive ${session.title}`} title="Archive (delete)" onClick={onArchive}>
              <Archive size={13} />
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
  group, selected, canOpen, queryBlank, onSelectProject, onNewChatInProject,
  onForgetProject, onOpenInEditor, onNewChatInGroup, renderSession,
}: {
  group: RepoGroup;
  selected: boolean;
  canOpen: boolean;
  queryBlank: boolean;
  onSelectProject(project: ProjectInfo): void;
  onNewChatInProject(project: ProjectInfo): void;
  onForgetProject(project: ProjectInfo): void;
  onOpenInEditor(project: ProjectInfo): void;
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
          canOpen={canOpen}
          onSelect={() => onSelectProject(project)}
          onNewChatHere={() => onNewChatInProject(project)}
          onForget={() => onForgetProject(project)}
          onOpenInEditor={() => onOpenInEditor(project)}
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
