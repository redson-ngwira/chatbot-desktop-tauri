// 15a fixture harness (counted file, not product UI): two throwaway
// fixture surfaces + a composer stand-in mounted under SurfaceStack-
// Provider with no shell code — the standalone proof for K1/K2/K9 until
// F5 mounts the provider in SurfaceHost. Exercises: mention close
// restoring focus+caret to the opener, approval Esc = declared skip
// logged (never a decide), menu-open Esc closing only the menu,
// busy/idle composer Esc outcomes, and K9 successor-after-removal.

import { useEffect, useRef, useState } from 'react';
import { SurfaceStackProvider, useSurfaceStack } from './SurfaceStack.tsx';
import type { EscapeOutcome } from './keymap.ts';

interface FixtureProps {
  draft: string;
  onDraft: (value: string) => void;
  busy: boolean;
  onToggleBusy: () => void;
  menuOpen: boolean;
  onToggleMenu: () => void;
  mentionOpen: boolean;
  approvalOpen: boolean;
  onMention: (open: boolean) => void;
  onApproval: (open: boolean) => void;
  log: string[];
}

function FixtureBody(props: FixtureProps) {
  const api = useSurfaceStack();
  const [middleGone, setMiddleGone] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const k9PaneRef = useRef<HTMLDivElement>(null);

  // Register the composer as the stack base for the harness lifetime.
  const pushSurface = api.pushSurface;
  const closeSurface = api.closeSurface;
  useEffect(() => {
    pushSurface({ id: 'fixture-composer', kind: 'composer' });
    return () => closeSurface('fixture-composer');
  }, [pushSurface, closeSurface]);

  const openMention = (event: React.MouseEvent) => {
    api.pushSurface({ id: 'fixture-mention', kind: 'mention', openerElement: event.currentTarget as HTMLElement });
    props.onMention(true);
  };
  const openApproval = (event: React.MouseEvent) => {
    api.pushSurface({ id: 'fixture-approval', kind: 'approval', openerElement: event.currentTarget as HTMLElement });
    props.onApproval(true);
  };
  const closeMention = () => { api.closeSurface('fixture-mention'); props.onMention(false); };
  const closeApproval = () => { api.closeSurface('fixture-approval'); props.onApproval(false); };

  // K9 demo: snapshot the successor BEFORE removing the focused button,
  // then focus it after the removal renders — never <body>.
  const removeMiddle = (event: React.MouseEvent<HTMLButtonElement>) => {
    const pane = k9PaneRef.current;
    const successor = pane ? api.successorFor(pane, event.currentTarget) : null;
    setMiddleGone(true);
    queueMicrotask(() => successor?.focus({ preventScroll: true }));
  };

  return (
    <div>
      <div data-surface-root ref={(el) => api.attachSurface('fixture-composer', el)}>
        <label>
          Fixture composer
          <textarea
            id="fixture-composer-text"
            ref={composerRef}
            rows={3}
            value={props.draft}
            onChange={(event) => props.onDraft(event.target.value)}
          />
        </label>
        <div>
          <button type="button" onClick={props.onToggleBusy}>
            Busy: {props.busy ? 'on' : 'off'}
          </button>
          <button type="button" onClick={props.onToggleMenu}>
            Menu: {props.menuOpen ? 'open' : 'closed'}
          </button>
          <button type="button" onClick={openMention}>Open mention fixture</button>
          <button type="button" onClick={openApproval}>Open approval fixture</button>
        </div>
        <div ref={k9PaneRef}>
          <button type="button">K9 sibling before</button>
          {!middleGone && (
            <button type="button" onClick={removeMiddle}>Remove me (focus → next sibling)</button>
          )}
          <button type="button">K9 sibling after</button>
        </div>
      </div>
      {props.menuOpen && <div role="menu" aria-label="Fixture menu">Fixture menu (Esc closes only this)</div>}
      {props.mentionOpen && (
        <div data-surface-root ref={(el) => api.attachSurface('fixture-mention', el)}>
          <input aria-label="Fixture mention filter" placeholder="Filter mentions" />
          <button type="button" onClick={closeMention}>Pick mention (close)</button>
        </div>
      )}
      {props.approvalOpen && (
        <div data-surface-root ref={(el) => api.attachSurface('fixture-approval', el)}>
          <p>Fixture approval — Esc is the declared skip, never a decision.</p>
          <button type="button">Approve once (fixture)</button>
          <button type="button">Decline with reason (fixture)</button>
          <button type="button" onClick={closeApproval}>Close fixture</button>
        </div>
      )}
      <ol aria-label="Escape outcomes">
        {props.log.map((entry, index) => <li key={`${entry}-${index}`}>{entry}</li>)}
      </ol>
    </div>
  );
}

export default function KeyboardFixtureHarness() {
  const [draft, setDraft] = useState('fixture draft');
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const handleOutcome = (outcome: EscapeOutcome, surfaceId: string | null) => {
    setLog((current) => [...current.slice(-7), `${outcome}${surfaceId ? ` on ${surfaceId}` : ''}`]);
    if (outcome === 'close-menu') setMenuOpen(false);
    if (outcome === 'close-surface') setMentionOpen(false);
    if (outcome === 'skip-approval') setApprovalOpen(false);
  };

  return (
    <SurfaceStackProvider
      fallbackFocusId="fixture-composer-text"
      escapeContext={() => ({ menuOpen, busy, composerEmpty: draft.trim() === '' })}
      onEscapeOutcome={handleOutcome}
    >
      <FixtureBody
        draft={draft}
        onDraft={setDraft}
        busy={busy}
        onToggleBusy={() => setBusy((value) => !value)}
        menuOpen={menuOpen}
        onToggleMenu={() => setMenuOpen((value) => !value)}
        mentionOpen={mentionOpen}
        approvalOpen={approvalOpen}
        onMention={setMentionOpen}
        onApproval={setApprovalOpen}
        log={log}
      />
    </SurfaceStackProvider>
  );
}
