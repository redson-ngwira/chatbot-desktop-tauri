// Slash-menu hook (C-31): caret-token phase + selection index +
// key ownership around the pure SlashMenuModel. Split from
// useComposeInteraction.ts for the file-size budget; ComposeBox
// wires it additively ahead of the main interaction hook (picker
// precedence: slash filter owns arrows/Tab/Enter/Esc while open,
// exactly like the `@` picker). Esc dismisses only this token
// occurrence (dismissal keyed by token start; leaving and
// retyping the token is a new occurrence only when the buffer
// no longer starts with that token at that start).

import { useMemo, useState } from 'react';
import {
  selectSlashCommand, slashCommandsFromSeam, slashPhaseAt,
  type SlashCommand, type SlashCommandSeam,
} from './SlashMenuModel.ts';

export interface UseSlashMenuDeps {
  draft: string;
  caret: number;
  /** S2-17 registry seam (array or seam object); empty = no menu. */
  commands?: SlashCommandSeam;
  /** Insert/replace buffer text (args-token phase entry). */
  onInsert(text: string, caret: number): void;
  /** No-arg dispatch through the typed-text submit pipeline. */
  onDispatchNoArg(command: SlashCommand): void;
}

export function useSlashMenu(deps: UseSlashMenuDeps) {
  const commands = useMemo(
    () => slashCommandsFromSeam(deps.commands),
    [deps.commands],
  );
  const [index, setIndex] = useState(0);
  const [dismissedStart, setDismissedStart] = useState<number | null>(null);

  const rawPhase = slashPhaseAt(deps.draft, deps.caret, commands);
  const phase = rawPhase.phase !== 'closed' && dismissedStart !== null &&
      rawPhase.range.start === dismissedStart
    ? { phase: 'closed' as const }
    : rawPhase;
  const items = phase.phase === 'filter' ? phase.items : [];
  const selectedIndex = items.length === 0
    ? 0 : Math.min(Math.max(index, 0), items.length - 1);
  const selected = items[selectedIndex];

  const choose = (cmd: SlashCommand): void => {
    if (rawPhase.phase !== 'filter') return;
    const decision = selectSlashCommand(deps.draft, rawPhase.range, cmd);
    if (decision === null) return;
    if (decision.kind === 'insert-token') {
      deps.onInsert(decision.text, decision.caret);
    } else {
      deps.onDispatchNoArg(cmd);
    }
    setDismissedStart(null);
    setIndex(0);
  };

  /** Returns true when the key was consumed by the slash surface. */
  const handleKey = (e: React.KeyboardEvent): boolean => {
    if (phase.phase === 'closed') return false;
    if (phase.phase === 'args') {
      // Argument phase: only Esc (dismiss this occurrence) is
      // owned; Enter submits the typed `/name args` pipeline text.
      if (e.key === 'Escape' && !e.repeat && !e.nativeEvent.isComposing) {
        e.preventDefault();
        setDismissedStart(phase.range.start);
        return true;
      }
      return false;
    }
    if (e.repeat || e.nativeEvent.isComposing) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex((i) => Math.min(
        Math.max(items.length - 1, 0),
        Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)),
      ));
      return true;
    }
    if (e.key === 'Tab' || e.key === 'Enter') {
      if (selected === undefined) return false;
      e.preventDefault();
      choose(selected);
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setDismissedStart(phase.range.start);
      return true;
    }
    return false;
  };

  return {
    phase, commands, selectedIndex,
    select: choose,
    hover: (i: number): void => setIndex(i),
    handleKey,
  };
}
