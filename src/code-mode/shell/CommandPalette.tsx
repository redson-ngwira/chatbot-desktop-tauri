// Command palette surface (K4, S-22): Ctrl/Cmd+Shift+P over the one
// binding table. Rendering/query/navigation decisions are the pure
// functions in keymap.ts (paletteEntries/filterPaletteCommands/
// movePaletteSelection) — this file is the thin DOM/React edge only:
// filter input, listbox, top-surface key ownership via the 15a
// SurfaceStack (push kind 'search' on mount; close restores focus to
// the opener), and execution through the host-supplied onExecute seam
// (the mount host maps action ids onto existing seams: host actions,
// CodeModeRoot callbacks, Timeline expand-all, ...). No second
// executor lives here. Mounted by shell in the CommandPaletteHost
// slot; Esc closes via onClose and never falls through to interrupt.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSurfaceStack } from './SurfaceStack.tsx';
import {
  detectPrimary, filterPaletteCommands, movePaletteSelection, paletteEntries,
  type HostSurface, type PaletteEntry, type PrimaryModifier,
} from './keymap.ts';
import type { KeymapOverrides } from '../store/preferences.ts';

export interface CommandPaletteProps {
  /** Run the selected binding-table action (host-owned executor seam). */
  onExecute?(actionId: string, entry: PaletteEntry): void;
  /** Close the palette (host state; focus returns via the stack). */
  onClose?(): void;
  /** ST-22 overrides; entries render effective chords. */
  keymapOverrides?: KeymapOverrides;
  primary?: PrimaryModifier;
  surface?: HostSurface;
  autoFocus?: boolean;
}

function useOptionalStack() {
  try { return useSurfaceStack(); } catch { return null; }
}

export function CommandPalette(props: CommandPaletteProps) {
  const stack = useOptionalStack();
  const surfaceId = 'command-palette';
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const primary = props.primary ??
    detectPrimary(typeof navigator === 'undefined' ? undefined : navigator.platform);
  const entries = useMemo(
    () => paletteEntries(primary, props.keymapOverrides ?? {}, props.surface ?? 'code'),
    [primary, props.keymapOverrides, props.surface],
  );
  const filtered = useMemo(() => filterPaletteCommands(query, entries), [query, entries]);

  useEffect(() => {
    stack?.pushSurface({ id: surfaceId, kind: 'search' });
    return () => stack?.closeSurface(surfaceId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surfaceId]);

  useEffect(() => {
    if (props.autoFocus !== false) inputRef.current?.focus({ preventScroll: true });
  }, [props.autoFocus]);

  const selected = filtered[Math.min(index, Math.max(0, filtered.length - 1))];
  const close = (): void => {
    stack?.closeSurface(surfaceId);
    props.onClose?.();
  };
  const execute = (entry: PaletteEntry | undefined): void => {
    if (entry === undefined) return;
    props.onExecute?.(entry.id, entry);
    close();
  };

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.repeat) return;
    if (stack !== null && !stack.receivesKeys(surfaceId)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' ||
        event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      setIndex((current) => movePaletteSelection(current, event.key, filtered.length));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      execute(selected);
    }
  };

  return (
    <div className="cm-command-palette" role="dialog" aria-modal="true"
      aria-label="Command palette" data-command-palette="open"
      onKeyDown={onKeyDown}>
      <input ref={inputRef} className="cm-shell-input cm-command-palette-input"
        type="text" role="combobox" aria-expanded={filtered.length > 0}
        aria-label="Command palette filter"
        aria-activedescendant={selected !== undefined ? `cm-palette-${selected.id}` : undefined}
        placeholder="Type a command…"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setIndex(0);
        }} />
      {filtered.length === 0 ? (
        <p className="cm-conv-note" role="status">No commands match “{query}”.</p>
      ) : (
        <div role="listbox" aria-label="Commands">
          {filtered.map((entry, entryIndex) => (
            <button key={entry.id} type="button" role="option"
              id={`cm-palette-${entry.id}`}
              aria-selected={entryIndex === index}
              className={`cm-btn cm-command-palette-item${entryIndex === index ? ' cm-conv-selected' : ''}`}
              onMouseEnter={() => setIndex(entryIndex)}
              onClick={() => execute(entry)}>
              <span>{entry.label}</span>
              <span className="cm-conv-note">{entry.context}</span>
              {entry.displayChord !== '' ? (
                <span className="cm-conv-note" aria-hidden="true">{entry.displayChord}</span>
              ) : null}
            </button>
          ))}
        </div>
      )}
      <p className="cm-conv-note">↑/↓ move · Enter runs · Esc closes</p>
    </div>
  );
}
