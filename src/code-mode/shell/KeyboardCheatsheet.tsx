// Keyboard cheatsheet (K7): Help -> Keyboard Shortcuts renders the
// active surface's groups projected from the one binding table via
// keymap.ts buildCheatsheetGroups — effective chords (ST-22 overrides
// resolved by resolveEffectiveChord) so the rendered chord is the
// chord dispatch will actually use; drift between table and this
// surface fails the keymap15b drift/count tests. Unbound OS-reserved
// rows render as Unbound with their recorded reason (K4) instead of a
// promised gesture. The final section is the fixed K10 platform
// text-editing constant (verbatim, never projected). Triggering is
// the host Help menu (help.keyboard-shortcuts), never a bare '?'
// keystroke, so '?' stays typeable in a draft. Remapping UI (K8
// rebind capture/reset) is F21 (PLAN F15-T2) and deliberately NOT
// built here; shell mounts this surface via its Help-menu slot.

import { useMemo, useRef } from 'react';
import {
  buildCheatsheetGroups, detectPrimary, PLATFORM_TEXT_SECTION,
  type HostSurface, type PrimaryModifier,
} from './keymap.ts';
import type { KeymapOverrides } from '../store/preferences.ts';

export interface KeyboardCheatsheetProps {
  surface?: HostSurface;
  keymapOverrides?: KeymapOverrides;
  primary?: PrimaryModifier;
  onClose?(): void;
}

export function KeyboardCheatsheet(props: KeyboardCheatsheetProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const primary = props.primary ??
    detectPrimary(typeof navigator === 'undefined' ? undefined : navigator.platform);
  const groups = useMemo(
    () => buildCheatsheetGroups(primary, props.keymapOverrides ?? {}, props.surface ?? 'code'),
    [primary, props.keymapOverrides, props.surface],
  );

  return (
    <section ref={rootRef} className="cm-keyboard-cheatsheet" role="dialog"
      aria-label="Keyboard shortcuts" tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          props.onClose?.();
        }
      }}>
      <h2>Keyboard Shortcuts</h2>
      {props.onClose !== undefined ? (
        <button type="button" className="cm-btn" onClick={props.onClose}>Close</button>
      ) : null}
      {groups.map((group) => (
        <div key={group.context} className="cm-keyboard-cheatsheet-group">
          <h3>{group.label}</h3>
          <dl>
            {group.rows.map((row) => (
              <div key={row.id} className="cm-keyboard-cheatsheet-row">
                <dt>{row.label}</dt>
                <dd>
                  {row.unboundReason !== undefined ? (
                    <span>Unbound — {row.unboundReason}</span>
                  ) : row.displayChord !== '' ? (
                    <span>{row.displayChord}</span>
                  ) : (
                    <span>Menu only</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      <div className="cm-keyboard-cheatsheet-group">
        <h3>Text editing</h3>
        <pre>{PLATFORM_TEXT_SECTION}</pre>
      </div>
    </section>
  );
}
