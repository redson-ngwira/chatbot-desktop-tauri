// Slash menu render (C-31): lists ONLY registered commands with
// per-item descriptions always shown; an argument-phase command
// renders its hint instead of a list. Zero registered commands (or
// a closed phase) renders nothing — never dead entries. Key
// handling lives in useSlashMenu (the textarea keeps focus, K2
// combobox model); this file renders + filters.

import type { SlashCommand, SlashPhase } from './SlashMenuModel.ts';

export interface SlashMenuProps {
  phase: SlashPhase;
  selectedIndex: number;
  onSelect(command: SlashCommand): void;
  onHover?(index: number): void;
}

export function SlashMenu(props: SlashMenuProps) {
  const { phase } = props;
  if (phase.phase === 'closed') return null;
  if (phase.phase === 'args') {
    return (
      <div className="cm-conv-picker cm-conv-picker-empty" role="status"
        aria-label="Slash command arguments">
        <p className="cm-conv-note">
          <strong>/{phase.command.name}</strong>
          {phase.command.description !== '' ? ` — ${phase.command.description}` : ''}
          {' '}Type arguments after the command, then Enter sends.
        </p>
      </div>
    );
  }
  if (phase.items.length === 0) return null;
  const selected = Math.min(Math.max(props.selectedIndex, 0), phase.items.length - 1);
  return (
    <div className="cm-conv-picker" role="listbox" aria-label="Slash commands"
      aria-activedescendant={`cm-slash-${selected}`}>
      {phase.items.map((cmd, i) => (
        <button key={cmd.id} type="button" id={`cm-slash-${i}`}
          role="option" aria-selected={i === selected}
          className={`cm-conv-picker-item${i === selected ? ' cm-conv-selected' : ''}`}
          onMouseEnter={() => props.onHover?.(i)}
          onClick={() => props.onSelect(cmd)}>
          <span className="cm-conv-picker-label">/{cmd.name}</span>
          <span className="cm-conv-picker-detail">
            {cmd.description !== '' ? cmd.description : '(no description)'}
            {cmd.argsSchema !== undefined ? ' · takes arguments' : ''}
          </span>
        </button>
      ))}
    </div>
  );
}
