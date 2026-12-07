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
// keystroke, so '?' stays typeable in a draft.
// K8 rebind UI (F21): each bindable row carries Rebind/Reset when the
// host wires onKeymapOverridesChange (CodeModeRoot applies them to
// the store, whose provider persists via preferenceAdapter ST-22).
// Activate Rebind, then capture ONE chord: the capture listener is
// registered only while capturing (capture phase, removed on
// commit/cancel/unmount), IME-composing keys are ignored, Esc
// cancels without clearing the existing binding, and validation
// (rebindModel → ST-22) rejects reserved strokes and same-context
// conflicts with the conflicting action named inline. Without the
// host callback the surface stays read-only and says so.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  bindingTable, buildCheatsheetGroups, chordFromKeyEvent, detectPrimary,
  formatChord, keymapBindingsForValidation, PLATFORM_TEXT_SECTION,
  type HostSurface, type PrimaryModifier,
} from './keymap.ts';
import { attemptRebind, hasOverride, removeOverride } from './rebindModel.ts';
import type { KeymapOverrides } from '../store/preferences.ts';

export interface KeyboardCheatsheetProps {
  surface?: HostSurface;
  keymapOverrides?: KeymapOverrides;
  primary?: PrimaryModifier;
  onClose?(): void;
  /** K8 persistence seam: validated next overrides (host applies). */
  onKeymapOverridesChange?(next: KeymapOverrides): void;
}

export function KeyboardCheatsheet(props: KeyboardCheatsheetProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const primary = props.primary ??
    detectPrimary(typeof navigator === 'undefined' ? undefined : navigator.platform);
  const overrides = props.keymapOverrides ?? {};
  const groups = useMemo(
    () => buildCheatsheetGroups(primary, overrides, props.surface ?? 'code'),
    [primary, overrides, props.surface],
  );
  const bindings = useMemo(() => keymapBindingsForValidation(primary), [primary]);
  const labels = useMemo(
    () => Object.fromEntries(bindingTable.map((r) => [r.id, r.label])),
    [],
  );
  const [capturingId, setCapturingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const latestRef = useRef({ overrides, onChange: props.onKeymapOverridesChange, bindings, labels });
  latestRef.current = { overrides, onChange: props.onKeymapOverridesChange, bindings, labels };
  const rebindEnabled = props.onKeymapOverridesChange !== undefined;

  // K8 capture: listener exists ONLY while capturing; capture phase
  // so Esc-cancel and chord keys never reach host dispatch or the
  // section's own Escape-close below.
  useEffect(() => {
    if (capturingId === null) return;
    const onCaptureKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || event.repeat) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setCapturingId(null);
        setErrors((prev) => {
          const next = { ...prev };
          delete next[capturingId];
          return next;
        });
        return;
      }
      const chord = chordFromKeyEvent(event);
      if (chord === null) return; // modifier-only press: keep capturing
      event.preventDefault();
      event.stopPropagation();
      const { overrides: current, onChange, bindings: binds, labels: lbls } = latestRef.current;
      const attempt = attemptRebind({
        bindings: binds, overrides: current, actionId: capturingId, chord, labels: lbls,
      });
      if (attempt.ok) {
        onChange?.(attempt.overrides);
        setCapturingId(null);
        setNotice(`Bound ${lbls[capturingId] ?? capturingId} to ${formatChord(chord)}.`);
        setErrors((prev) => {
          const next = { ...prev };
          delete next[capturingId];
          return next;
        });
      } else {
        setErrors((prev) => ({ ...prev, [capturingId]: attempt.error ?? 'That chord can’t be bound.' }));
      }
    };
    window.addEventListener('keydown', onCaptureKeyDown, true);
    return () => window.removeEventListener('keydown', onCaptureKeyDown, true);
  }, [capturingId]);

  const startCapture = (actionId: string): void => {
    setNotice('');
    setCapturingId(actionId);
  };
  const resetRow = (actionId: string): void => {
    props.onKeymapOverridesChange?.(removeOverride(overrides, actionId));
    setNotice(`Reset ${labels[actionId] ?? actionId} to its default chord.`);
  };
  const resetAll = (): void => {
    props.onKeymapOverridesChange?.({});
    setErrors({});
    setNotice('All shortcut overrides reset to their defaults.');
  };

  return (
    <section ref={rootRef} className="cm-keyboard-cheatsheet" role="dialog"
      aria-label="Keyboard shortcuts" tabIndex={-1}
      onKeyDown={(event) => {
        if (capturingId !== null) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          props.onClose?.();
        }
      }}>
      <h2>Keyboard Shortcuts</h2>
      {props.onClose !== undefined ? (
        <button type="button" className="cm-btn" onClick={props.onClose}>Close</button>
      ) : null}
      {!rebindEnabled ? (
        <p className="cm-conv-note" role="status">
          Rebinding isn’t wired in this host — shortcuts are shown read-only.
        </p>
      ) : Object.keys(overrides).length > 0 ? (
        <button type="button" className="cm-btn" onClick={resetAll}>
          Reset all overrides
        </button>
      ) : null}
      {notice !== '' ? <p className="cm-conv-note" role="status">{notice}</p> : null}
      {groups.map((group) => (
        <div key={group.context} className="cm-keyboard-cheatsheet-group">
          <h3>{group.label}</h3>
          <dl>
            {group.rows.map((row) => {
              const capturing = capturingId === row.id;
              const error = errors[row.id];
              return (
                <div key={row.id} className="cm-keyboard-cheatsheet-row">
                  <dt>{row.label}</dt>
                  <dd>
                    {capturing ? (
                      <span role="status">Press a chord… (Esc cancels)</span>
                    ) : row.unboundReason !== undefined ? (
                      <span>Unbound — {row.unboundReason}</span>
                    ) : row.displayChord !== '' ? (
                      <span>{row.displayChord}</span>
                    ) : (
                      <span>Menu only</span>
                    )}
                    {rebindEnabled && row.unboundReason === undefined ? (
                      <span className="cm-keyboard-cheatsheet-rebind">
                        <button type="button" className="cm-btn"
                          aria-label={`Rebind ${row.label}`}
                          aria-pressed={capturing}
                          onClick={() => (capturing ? setCapturingId(null) : startCapture(row.id))}>
                          {capturing ? 'Cancel rebind' : 'Rebind'}
                        </button>
                        {hasOverride(overrides, row.id) ? (
                          <button type="button" className="cm-btn"
                            aria-label={`Reset ${row.label} to default`}
                            onClick={() => resetRow(row.id)}>
                            Reset
                          </button>
                        ) : null}
                      </span>
                    ) : null}
                    {error !== undefined ? (
                      <span className="cm-conv-note" role="alert">{error}</span>
                    ) : null}
                  </dd>
                </div>
              );
            })}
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
