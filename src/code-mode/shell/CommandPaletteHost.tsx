// Command palette mount slot in chrome (S-22). Shell owns placement
// only: the chrome button + chord hint here, and the fixed slot the
// palette mounts into. Palette rendering and the binding table are
// keyboard-focus-owned (completed in F15b/K4); the chord hint is
// projected from that table via keymap.ts (defaultChordFor) rather
// than hard-coded, so overrides/f15b changes flow through one source.
// The palette opens only when the Code surface is top surface — the
// parent gates `open`/onOpen on the surface stack; Esc/focus return
// are the stack's (S-08/S-18), never this slot's own key handling.

import type { ReactNode } from 'react';
import { bindingTable, defaultChordFor, type PrimaryModifier } from './keymap.ts';

export interface CommandPaletteHostProps {
  /** Open the palette (parent checks top-surface before setting). */
  onOpen?: () => void;
  /** Controlled open state for the mounted palette node. */
  open?: boolean;
  /** Palette UI supplied by keyboard-focus (F15b). Rendered only
   * while open; absent in F5, which is correct for the seam. */
  palette?: ReactNode;
  /** Explicit chord hint override; default projects the K1 table. */
  chordHint?: string;
  label?: string;
}

function formatChord(chord: string): string {
  return chord
    .split('+')
    .map((part) => {
      if (part === 'ctrl') return 'Ctrl';
      if (part === 'meta') return 'Cmd';
      if (part === 'alt') return 'Alt';
      if (part === 'shift') return 'Shift';
      return part.length === 1 ? part.toUpperCase() : part;
    })
    .join('+');
}

export function defaultPaletteChordHint(): string | null {
  const row = bindingTable.find((item) => item.id === 'command-palette.open');
  if (!row) return null;
  const primary: PrimaryModifier =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
      ? 'meta'
      : 'ctrl';
  const chord = defaultChordFor(row, primary);
  return chord === null ? null : formatChord(chord);
}

export function CommandPaletteHost(props: CommandPaletteHostProps) {
  const hint = props.chordHint ?? defaultPaletteChordHint();
  const label = props.label ?? 'Command palette';
  return (
    <>
      <button
        type="button"
        className="cm-btn"
        data-command-palette-host="slot"
        aria-haspopup="dialog"
        aria-expanded={props.open === true}
        disabled={props.onOpen === undefined}
        onClick={props.onOpen}
      >
        {label}
        {hint ? (
          <span className="cm-profile-lifetime" aria-hidden="true"> ({hint})</span>
        ) : null}
      </button>
      {props.open && props.palette ? (
        <div data-command-palette-slot="mounted">{props.palette}</div>
      ) : null}
    </>
  );
}
