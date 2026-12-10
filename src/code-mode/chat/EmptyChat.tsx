import { useState, type ReactNode } from 'react';
import {
  Bug, ChevronDown, FolderOpen, ListOrdered, Monitor, Triangle, Zap,
} from 'lucide-react';
import {
  canPickWorkspaceFolder, pickWorkspaceFolder, selectWorkspaceProject, useWorkspaceState,
} from '../app/workspaceRoot.ts';

const startMenuItemStyle = {
  display: 'flex', alignItems: 'center', gap: 7, font: 'inherit', fontSize: 12.5,
  color: 'inherit', background: 'transparent', border: 0, borderRadius: 6,
  padding: '6px 8px', cursor: 'pointer', textAlign: 'left' as const, whiteSpace: 'nowrap',
} as const;

export interface StarterSuggestion {
  id: string;
  label: string;
  desc: string;
  prompt: string;
  icon: typeof Bug;
  iconClass: string;
}

/** Starter rows under the empty composer (screenshot 00_13_06). */
export const STARTER_SUGGESTIONS: StarterSuggestion[] = [
  {
    id: 'deploy',
    label: 'Deploy my prototype',
    desc: 'Put a project on a shareable live link',
    prompt: 'Deploy my prototype and put it on a shareable live link',
    icon: Triangle,
    iconClass: 'cm-starter-icon--deploy',
  },
  {
    id: 'database',
    label: 'Review my database',
    desc: 'Check schema, indexes, and risky access rules',
    prompt: 'Review my database schema, indexes, and risky access rules',
    icon: Zap,
    iconClass: 'cm-starter-icon--zap',
  },
  {
    id: 'plan',
    label: 'Start with a plan',
    desc: 'Align on implementation before writing code',
    prompt: 'Start with a plan: align on implementation before writing code',
    icon: ListOrdered,
    iconClass: '',
  },
  {
    id: 'debug',
    label: 'Debug an issue',
    desc: 'Find root causes and fix tricky bugs',
    prompt: 'Debug an issue: find root causes and fix tricky bugs',
    icon: Bug,
    iconClass: '',
  },
];

export interface EmptyChatProps {
  /** The composer, owned by the parent (seeded via key/remount). */
  children: ReactNode;
  onPlanNewIdea(): void;
  onSuggestion(prompt: string): void;
  /**
   * Split panes show the repository selector and a Multitask chip
   * (screenshots 01_04_04+) instead of "Start from scratch".
   */
  variant?: 'default' | 'split';
  folderName?: string;
  onMultitask?: () => void;
  /** Explicit workspace pick handler; absent = the workspace store picker. */
  onPickFolder?: () => void;
  /** Explicit picker availability; absent = store/Tauri availability. */
  canPickFolder?: boolean;
}

/**
 * Empty conversation state (screenshot 00_13_06): environment selectors
 * above the composer, the "Plan New Idea" mode chip below it, and starter
 * suggestion rows. There is no Claude Code conversation importer on any
 * host path, so the Cursor-style import footer does not render. The
 * selectors open the real workspace folder picker in the desktop app
 * (label = selected root leaf, title = full path) and are honestly
 * disabled outside it; a cancelled picker changes nothing.
 */
export default function EmptyChat({
  children, onPlanNewIdea, onSuggestion, variant = 'default', folderName, onMultitask,
  onPickFolder, canPickFolder,
}: EmptyChatProps) {
  const workspace = useWorkspaceState();
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const canPick = canPickFolder ?? canPickWorkspaceFolder();
  const leaf = workspace.leaf ?? (folderName && folderName.trim() !== '' ? folderName : null);
  const pickerTitle = workspace.root
    ?? (canPick ? 'Choose a folder' : 'Folder picker is only available in the desktop app');
  const selectorStyle = { cursor: canPick ? 'pointer' as const : 'not-allowed' as const };

  function handlePickFolder(): void {
    if (!canPick) return;
    if (onPickFolder) { onPickFolder(); return; }
    void pickWorkspaceFolder().catch(() => undefined);
  }
  return (
    <div className="cm-empty-wrap">
      <div className="cm-empty-main">
        <div className="cm-empty-selectors">
          {variant === 'split' ? (
            <button
              type="button"
              className="cm-empty-selector"
              style={selectorStyle}
              aria-disabled={!canPick || undefined}
              title={pickerTitle}
              onClick={handlePickFolder}
            >
              {leaf ?? 'Repository'}
              <ChevronDown size={13} aria-hidden="true" />
            </button>
          ) : (
            <span style={{ position: 'relative' }}>
              <button
                type="button"
                className="cm-empty-selector"
                style={selectorStyle}
                aria-disabled={!canPick || undefined}
                aria-haspopup="menu"
                aria-expanded={startMenuOpen}
                title={canPick ? 'Start mode' : 'Folder picker is only available in the desktop app'}
                onClick={() => { if (canPick) setStartMenuOpen((open) => !open); }}
              >
                Start from scratch
                <ChevronDown size={13} aria-hidden="true" />
              </button>
              {canPick && startMenuOpen ? (
                <span
                  role="menu"
                  aria-label="Start mode"
                  style={{
                    position: 'absolute', top: 'calc(100% + 4px)', left: 0, zIndex: 30,
                    display: 'flex', flexDirection: 'column', minWidth: 210,
                    background: 'var(--cm-surface)', border: '1px solid var(--cm-border)',
                    borderRadius: 8, padding: 4, boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
                  }}
                >
                  <button type="button" role="menuitem" style={startMenuItemStyle}
                    onClick={() => setStartMenuOpen(false)}>
                    Start from scratch
                  </button>
                  <button type="button" role="menuitem" style={startMenuItemStyle}
                    onClick={() => { setStartMenuOpen(false); handlePickFolder(); }}>
                    <FolderOpen size={13} aria-hidden="true" /> Open folder…
                  </button>
                  {workspace.projects.map((project) => (
                    <button
                      key={project.path}
                      type="button"
                      role="menuitem"
                      style={startMenuItemStyle}
                      title={project.path}
                      onClick={() => {
                        setStartMenuOpen(false);
                        if (onPickFolder) { onPickFolder(); return; }
                        void selectWorkspaceProject(project).catch(() => undefined);
                      }}
                    >
                      <FolderOpen size={13} aria-hidden="true" /> {project.name}
                    </button>
                  ))}
                </span>
              ) : null}
            </span>
          )}
          <button
            type="button"
            className="cm-empty-selector"
            style={selectorStyle}
            aria-disabled={!canPick || undefined}
            title={pickerTitle}
            onClick={handlePickFolder}
          >
            <Monitor size={13} aria-hidden="true" />
            {leaf ?? 'This Computer'}
            <ChevronDown size={13} aria-hidden="true" />
          </button>
        </div>

        {children}

        <div className="cm-empty-plan-row">
          <button type="button" className="cm-empty-plan-chip" onClick={onPlanNewIdea}>
            Plan New Idea
            <span className="cm-empty-plan-kbd">⇥ Tab</span>
          </button>
          {variant === 'split' && onMultitask ? (
            <button type="button" className="cm-empty-plan-chip" onClick={onMultitask}>
              Multitask
            </button>
          ) : null}
        </div>

        <div className="cm-starters" role="list" aria-label="Starters">
          {STARTER_SUGGESTIONS.map((suggestion) => {
            const Icon = suggestion.icon;
            return (
              <button
                key={suggestion.id}
                type="button"
                role="listitem"
                className="cm-starter-row"
                onClick={() => onSuggestion(suggestion.prompt)}
              >
                <span className={`cm-starter-icon ${suggestion.iconClass}`} aria-hidden="true">
                  <Icon size={13} fill={suggestion.id === 'deploy' ? 'currentColor' : 'none'} />
                </span>
                <span className="cm-starter-label">{suggestion.label}</span>
                <span className="cm-starter-desc">{suggestion.desc}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
