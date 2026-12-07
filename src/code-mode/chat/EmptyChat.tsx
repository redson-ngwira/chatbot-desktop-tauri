import type { ReactNode } from 'react';
import {
  Bug, ChevronDown, ListOrdered, Monitor, Package, Sparkles, Triangle, Zap,
} from 'lucide-react';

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
}

/**
 * Empty conversation state (screenshot 00_13_06): environment selectors
 * above the composer, the "Plan New Idea" mode chip below it, starter
 * suggestion rows, and the conversation-import footer. Selectors and
 * import are honestly disabled in this preview wave.
 */
export default function EmptyChat({
  children, onPlanNewIdea, onSuggestion, variant = 'default', folderName, onMultitask,
}: EmptyChatProps) {
  return (
    <div className="cm-empty-wrap">
      <div className="cm-empty-main">
        <div className="cm-empty-selectors">
          {variant === 'split' ? (
            <button
              type="button"
              className="cm-empty-selector"
              aria-disabled="true"
              title="Repository picker isn't available in this preview"
              onClick={(event) => event.preventDefault()}
            >
              {folderName || 'Repository'}
              <ChevronDown size={13} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="cm-empty-selector"
              aria-disabled="true"
              title="Start mode isn't available in this preview"
              onClick={(event) => event.preventDefault()}
            >
              Start from scratch
              <ChevronDown size={13} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="cm-empty-selector"
            aria-disabled="true"
            title="Environment picker isn't available in this preview"
            onClick={(event) => event.preventDefault()}
          >
            <Monitor size={13} aria-hidden="true" />
            This Computer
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

      <button
        type="button"
        className="cm-import-footer"
        aria-label="Import conversations (not available in this preview)"
        aria-disabled="true"
        title="Import isn't available in this preview"
        onClick={(event) => event.preventDefault()}
      >
        <span className="cm-import-tile cm-import-tile--claude" aria-hidden="true">
          <Sparkles size={13} />
        </span>
        <span className="cm-import-dots" aria-hidden="true">···</span>
        <span className="cm-import-tile cm-import-tile--bot" aria-hidden="true">
          <Package size={13} />
        </span>
        <span className="cm-import-text">
          <span className="cm-import-title">Import your Claude Code conversations</span>
          <span className="cm-import-sub">Sync your chats and continue them in Redchats</span>
        </span>
      </button>
    </div>
  );
}
