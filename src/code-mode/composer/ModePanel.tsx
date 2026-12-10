import { useState } from 'react';
import {
  BugOff, Check, ChevronRight, Code2, ListOrdered, MessageCircle,
  Orbit, Paperclip, Search, Server, type LucideIcon,
} from 'lucide-react';
import type { ComposerMode } from './composerLogic.ts';
import './modePanel.css';

export interface ModeMeta {
  label: string;
  desc: string;
  icon: LucideIcon;
  /** Icon tint class (screenshot mode colours). */
  iconClass: string;
}

/** Mode rows offered by the composer panel (screenshot 00_43_37). */
export const MODE_META: Record<ComposerMode, ModeMeta> = {
  code: {
    label: 'Build',
    desc: 'Edit files and run project commands',
    icon: Code2,
    iconClass: 'cm-mode-icon--muted',
  },
  plan: {
    label: 'Plan',
    desc: 'Inspect the project and propose changes',
    icon: ListOrdered,
    iconClass: 'cm-mode-icon--plan',
  },
  debug: {
    label: 'Debug',
    desc: 'Investigate an issue without making edits',
    icon: BugOff,
    iconClass: 'cm-mode-icon--debug',
  },
  multitask: {
    label: 'Multitask',
    desc: 'Coordinate investigations and changes across the project',
    icon: Orbit,
    iconClass: 'cm-mode-icon--multitask',
  },
  ask: {
    label: 'Ask',
    desc: 'Answer questions without making edits',
    icon: MessageCircle,
    iconClass: 'cm-mode-icon--ask',
  },
};

const PANEL_MODES = Object.keys(MODE_META) as ComposerMode[];

export interface ModePanelProps {
  mode: ComposerMode;
  onModeChange(mode: ComposerMode): void;
  onClose(): void;
  /** Attach row: hands over to the @-mention menu. */
  onAttach(): void;
  /** MCP row: opens the MCP panel. */
  onOpenMcp(): void;
}

/**
 * Composer mode panel opened from the + button (screenshot
 * 00_43_37): searchable mode rows (Plan/Debug/Multitask/Ask) with
 * Attach and MCP entries below. Selecting a mode attaches its
 * coloured chip inside the composer (owned by Composer state).
 */
export default function ModePanel({
  mode, onModeChange, onClose, onAttach, onOpenMcp,
}: ModePanelProps) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const rows = PANEL_MODES.filter((id) => {
    const meta = MODE_META[id];
    return needle === ''
      || meta.label.toLowerCase().includes(needle)
      || meta.desc.toLowerCase().includes(needle);
  });

  return (
    <div className="cm-menu cm-menu--wide" data-align="left" role="menu" aria-label="Modes and attach">
      <label className="cm-menu-search">
        <Search size={14} aria-hidden />
        <input
          aria-label="Search skills, context, chats"
          placeholder="Search skills, context, chats…"
          value={query}
          autoFocus
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {rows.map((id) => {
        const meta = MODE_META[id];
        const Icon = meta.icon;
        const selected = mode === id;
        return (
          <button
            key={id}
            type="button"
            className="cm-menu-row"
            role="menuitemradio"
            aria-checked={selected}
            data-active={selected || undefined}
            onClick={() => { onModeChange(id); onClose(); }}
          >
            <Icon size={15} className={meta.iconClass} aria-hidden />
            <span className="cm-mode-row-label">{meta.label}</span>
            <span className="cm-menu-sub cm-mode-row-desc">{meta.desc}</span>
            {selected ? <Check size={14} aria-hidden /> : null}
          </button>
        );
      })}
      <div className="cm-menu-divider" aria-hidden="true" />
      <button
        type="button"
        className="cm-menu-row"
        role="menuitem"
        onClick={onAttach}
      >
        <Paperclip size={15} className="cm-mode-icon--muted" aria-hidden />
        <span className="cm-mode-row-label">Attach</span>
      </button>
      <button
        type="button"
        className="cm-menu-row"
        role="menuitem"
        aria-haspopup="menu"
        onClick={onOpenMcp}
      >
        <Server size={15} className="cm-mode-icon--muted" aria-hidden />
        <span className="cm-mode-row-label">MCP</span>
        <ChevronRight size={14} className="cm-menu-fact" aria-hidden />
      </button>
    </div>
  );
}
