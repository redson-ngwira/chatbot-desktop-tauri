// Second-window host seam for the Review pane (S-16) — F5 scope only.
// The live pop-out is sequenced in F21-T7 as an experiment on the rust
// RP-U26 second-window/label-gate seam: pop-out opens a second Tauri
// window hosting the SAME review pane component on the same session
// projection (one writer; mutations refetch phase in both windows, no
// optimistic phase). Zoom/free tiling are the rejected hatch forms.
//
// What F5 lands is the webview-side host API: the dock/pop-out toggle,
// the window frame chrome, and focus return to the opener on close.
// F21 live-window experiment FINDING (recorded, re-checked): the
// RP-U26 second-window host seam has NOT landed — there is no
// `src-tauri/src/code/host/window.rs`, no bridge `ports/hostSeams.ts`
// descriptor wrapper, and `src-tauri/capabilities/main.json` grants
// only the "main" window (permissions: core:window:allow-close,
// allow-is-fullscreen, allow-set-fullscreen — no
// core:webview:allow-create-webview-window), and no hash-route
// standalone-review render exists in src/main.tsx/src/app. A
// labelled second window therefore cannot honestly open today;
// the exact capability lines the coordinator must add are named in
// the docked reason below. `available`
// therefore stays false and the pane renders docked with the reason
// in visible text — never a fake window. Closing (once RP-U26 lands)
// docks back and returns focus to
// the Review tab opener via the keyboard stack's restore (S-18); the
// fallback here is the host's own toggle, the element that opened it.

import { useEffect, useRef, type ReactNode } from 'react';

export interface ReviewPopoutProps {
  /** Pane content (review-folder-owned), rendered docked. */
  children: ReactNode;
  /** F21/RP-U26 provenance: true only once the host proves a labelled
   * second window on this platform. Defaults false (docked only). */
  available?: boolean;
  /** Controlled pop-out state (F21 host owns the real window). */
  open?: boolean;
  onOpenChange?(open: boolean): void;
  /** F21 host seam: ask the host to open the labelled second window. */
  onRequestPopOut?: () => void;
  /** F21 second-window mount content (same pane, other window). */
  popOutSlot?: ReactNode;
  label?: string;
  /** Visible reason shown while pop-out is unavailable. */
  unavailableReason?: string;
  /** Called on close so the parent can restore focus via S-18. */
  onCloseFocusReturn?(): void;
}

export function ReviewPopout(props: ReviewPopoutProps) {
  const toggleRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  const available = props.available === true;
  const open = available && props.open === true;
  const label = props.label ?? 'Review';
  const reasonId = `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-popout-reason`;

  // Focus return on close (S-16): focus lands back on the toggle that
  // opened the pop-out (the Review tab's opener affordance) unless the
  // parent has already restored via the surface stack.
  useEffect(() => {
    if (wasOpenRef.current && !open) {
      props.onCloseFocusReturn?.();
      toggleRef.current?.focus({ preventScroll: true });
    }
    wasOpenRef.current = open;
  }, [open, props]);

  if (open) {
    return (
      <section
        className="cm-review-popout"
        aria-label={`${label} pop-out window`}
        data-review-popout="open"
        data-review-popout-seam="f21-host"
      >
        <div className="cm-one-view-bar">
          <span>{label} — popped out</span>
          <button
            type="button"
            className="cm-btn"
            ref={toggleRef}
            onClick={() => props.onOpenChange?.(false)}
          >
            Close pop-out
          </button>
        </div>
        {/* F21/RP-U26 hosts the same pane here in its own window; in
            this webview the slot stays empty rather than faking one. */}
        {props.popOutSlot ?? <div data-review-popout-slot="second-window-f21" />}
      </section>
    );
  }

  return (
    <section aria-label={label} data-review-popout="docked">
      <div className="cm-one-view-bar">
        <span>{label}</span>
        <button
          type="button"
          className="cm-btn"
          ref={toggleRef}
          disabled={!available}
          aria-describedby={available ? undefined : reasonId}
          aria-haspopup="dialog"
          onClick={() => {
            if (!available) return;
            props.onRequestPopOut?.();
            props.onOpenChange?.(true);
          }}
        >
          Pop out {label}
        </button>
        {!available ? (
          <span id={reasonId} role="status">
            {props.unavailableReason ??
              'Pop-out stays docked — the RP-U26 second-window host seam isn’t wired in this build: src-tauri/capabilities/main.json (windows: ["main"]) lacks core:webview:allow-create-webview-window, and no capability targets a second window label. Review renders only here.'}
          </span>
        ) : null}
      </div>
      {props.children}
    </section>
  );
}
