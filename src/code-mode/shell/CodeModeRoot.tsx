// Composition root for the Code surface (S-17a seam half; live HostApp
// mount is F21-T7 — standalone-mountable without it). Wiring only:
// F3a CodeStoreProvider + the one 15a surface-stack mount (via
// SurfaceHost's SurfaceStackMount) + WorkspaceFrame with slots. No
// feature logic, precedence list (15a owns order, X-05) or banner
// markup (X-13 slot only). Absent slots render marked F5 fixtures
// until real owners land (F6 conversation, F10 tasks, F8/F11 panes,
// F14b BannerStack, F15b palette).

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CodeStoreProvider, useBanners, useCodeStoreActions, useKeymapOverrides, useLayout,
  useProfile, useReadiness, useSelection,
  type Banner, type KeymapOverrides, type LayoutPreference,
  type PreferenceAdapter, type PreferenceStorage, type SelectionState,
} from '../store/index.ts';
import type { EscapeContext, EscapeOutcome } from './keymap.ts';
import { isContextSectionVisible, solveConcession } from './RegionLayout.ts';
import { WorkspaceFrame } from './WorkspaceFrame.tsx';
import {
  SurfaceHost, SurfaceStackMount, ShellFixturePaneBody,
  fixtureInspectorPanes, type InspectorPaneDef,
} from './SurfaceHost.tsx';

import { useSurfaceStack } from './SurfaceStack.tsx';
import { ProfileSwitch } from './ProfileSwitch.tsx';
import { StatusStack } from './StatusStack.tsx';
import { CommandPaletteHost } from './CommandPaletteHost.tsx';
import { CommandPalette } from './CommandPalette.tsx'; import { KeyboardCheatsheet } from './KeyboardCheatsheet.tsx';
import { codeActionIntent } from './codeActionModel.ts';
import { ReviewPopout } from './ReviewPopout.tsx';

export const DEFAULT_FIXTURE_FOCUS_ID = 'code-composer-fixture';

export interface CodeModeRootProps {
  /** Account id (sole live profile, D-LOCAL=B) — store construction. */
  profile: string;
  storage?: PreferenceStorage;
  adapter?: PreferenceAdapter;
  initialLayout?: LayoutPreference;
  initialKeymapOverrides?: KeymapOverrides;
  initialSelection?: Partial<SelectionState>;
  initialBanners?: readonly Banner[];
  theme?: 'light' | 'dark';
  viewportWidth?: number;
  fallbackFocusId?: string;
  escapeContext?: () => EscapeContext;
  onEscapeOutcome?: (outcome: EscapeOutcome, surfaceId: string | null) => void;
  // Slots (real owners replace fixtures from F6+)
  tasksSlot?: ReactNode;
  conversationSlot?: ReactNode;
  inspectorPanes?: readonly InspectorPaneDef[];
  switcherSlot?: ReactNode;
  contextSlot?: ReactNode;
  contextSection?: ReactNode;
  contextSectionPaneId?: string;
  runActivitySlot?: ReactNode;
  bannerStackNode?: ReactNode;
  onBannerAction?: (actionId: string) => void;
  commandPaletteNode?: ReactNode;
  paletteOpen?: boolean;
  onCommandPaletteOpen?: () => void;
  headerExtra?: ReactNode;
  // Profile switch seam (S-09/S-10)
  profileLabel?: string;
  profileSeatLabel?: string;
  profileBlockers?: readonly string[];
  onProfileChange?: () => void;
  defaultInspectorPanelId?: string | null;
  modeFrozenLabel?: string;
  // Review pop-out seam (S-16, live experiment F21-T7)
  reviewPopOutAvailable?: boolean;
  onReviewPopOutRequest?: () => void;
  onReadinessRetry?: () => void; codeAction?: { actionId: string; sequence: number } | null; onExpandAllRequest?: () => void; onModeCycleRequest?: () => void; onModelCycleRequest?: () => void; onQuickOpenRequest?: () => void; onCodeActionUnhandled?: (actionId: string) => void; onKeymapOverridesChange?: (overrides: KeymapOverrides) => void; shortcutsOpen?: boolean; onShortcutsClose?: () => void;
}

function FixtureConversationPane(props: { focusId: string }) {
  const surfaceStack = useSurfaceStack();
  const [draft, setDraft] = useState('Fixture draft — survives hide/show and task switches.');
  const { pushSurface, closeSurface } = surfaceStack;
  useEffect(() => {
    pushSurface({ id: 'fixture-composer', kind: 'composer' });
    return () => closeSurface('fixture-composer');
  }, [pushSurface, closeSurface]);
  return (
    <div className="cm-fixture-pane" data-fixture-pane="conversation">
      <p>
        <strong>Conversation fixture pane</strong>
        <span className="cm-fixture-tag">fixture — replaced in F6</span>
      </p>
      <div className="cm-fixture-scroll">
        {Array.from({ length: 10 }, (_, index) => (
          <p key={index}>Fixture conversation line {index + 1} (scroll must survive).</p>))}
      </div>
      <label className="cm-fixture-form">
        Fixture composer
        <textarea id={props.focusId} className="cm-shell-textarea" rows={3}
          value={draft} onChange={(event) => setDraft(event.target.value)} />
      </label>
    </div>
  );
}

function FixtureTasksPane() {
  const [filter, setFilter] = useState('');
  return (
    <div className="cm-fixture-pane" data-fixture-pane="tasks">
      <p>
        <strong>Tasks fixture rail</strong>
        <span className="cm-fixture-tag">fixture — replaced in F10</span>
      </p>
      <label className="cm-fixture-form">
        Fixture filter
        <input className="cm-shell-input" value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter survives rail collapse" />
      </label>
      <div className="cm-fixture-scroll" aria-label="Fixture tasks">
        <p>Fixture task one</p>
        <p>Fixture task two</p>
      </div>
    </div>
  );
}

function useMeasuredWidth(ref: React.RefObject<HTMLDivElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next !== undefined) setWidth(Math.round(next));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

function ShellBody(props: CodeModeRootProps) {
  const layout = useLayout();
  const actions = useCodeStoreActions();
  const selection = useSelection();
  const banners = useBanners();
  const readiness = useReadiness();
  const profile = useProfile(); const keymapOverrides = useKeymapOverrides();
  const [reviewOpen, setReviewOpen] = useState(false); const [paletteInternal, setPaletteInternal] = useState(false); const signalSeq = useRef(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const measuredWidth = useMeasuredWidth(wrapRef);

  const toggleInspector = (open: boolean) => {
    if (open) actions.showView('inspector');
    else {
      actions.patchLayout({ inspector: false });
      if (selection.view === 'inspector') actions.setView('conversation');
    }
  };
  const toggleTasks = (open: boolean) => {
    if (open) actions.showView('tasks');
    else {
      actions.patchLayout({ tasks: false });
      if (selection.view === 'tasks') actions.setView('conversation');
    }
  };

  // S-23 gate: run the same pure solver the frame renders from and mount
  // the Context section only when the inspector is openly rendered at
  // or above its floor. Placement/gating only — data stays session-side.
  const contextViewport = props.viewportWidth ?? measuredWidth;
  const contextVisible = isContextSectionVisible(solveConcession({
    viewportWidth: contextViewport,
    storedWidth: layout.width,
    inspectorOpen: layout.inspector,
    tasksOpen: layout.tasks,
  }));

  const reviewFixture = (
    <ReviewPopout
      available={props.reviewPopOutAvailable}
      open={reviewOpen}
      onOpenChange={setReviewOpen}
      onRequestPopOut={props.onReviewPopOutRequest}
    >
      <ShellFixturePaneBody
        title="Review fixture pane"
        detail="Throwaway F5 seam pane standing in for the review folder surface (F8+)."
      />
    </ReviewPopout>
  );
  const panes = props.inspectorPanes ?? fixtureInspectorPanes(reviewFixture);
  const dispatchLocal = (actionId: string): void => { const intent = codeActionIntent(actionId); if (intent.kind === 'pane-tab') { const pane = panes[intent.index]; if (pane !== undefined) { actions.setPanel(pane.id); actions.showView('inspector'); } } else if (intent.kind === 'palette') { setPaletteInternal(true); props.onCommandPaletteOpen?.(); } else if (intent.kind === 'expand-all') props.onExpandAllRequest?.(); else if (intent.kind === 'mode-cycle') props.onModeCycleRequest?.(); else if (intent.kind === 'model-cycle') props.onModelCycleRequest?.(); else if (intent.kind === 'quick-open') props.onQuickOpenRequest?.(); else if (intent.kind === 'unhandled') props.onCodeActionUnhandled?.(actionId); };
  useEffect(() => { const s = props.codeAction; if (s !== null && s !== undefined && s.sequence !== signalSeq.current) { signalSeq.current = s.sequence; dispatchLocal(s.actionId); } }, [props.codeAction]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { props.onKeymapOverridesChange?.(keymapOverrides); }, [keymapOverrides]); // eslint-disable-line react-hooks/exhaustive-deps
  const applyKeymapOverrides = (next: KeymapOverrides): void => { for (const id of Object.keys(keymapOverrides)) if (!(id in next)) actions.removeKeymapOverride(id); for (const [id, chord] of Object.entries(next)) if (keymapOverrides[id] !== chord) actions.setKeymapOverride(id, chord); };

  // S-12: checking stays plain text (never a content-implying skeleton);
  // failure is a named in-frame alert with cause code + optional retry.
  const notice =
    readiness.status === 'pending' ? (
      <p className="cm-readiness" role="status">Checking your account…</p>
    ) : readiness.status === 'failed' ? (
      <div role="alert" className="cm-readiness--failed">
        <p>{readiness.error?.message ?? 'Code session failed to start.'}
          {readiness.error ? ` (${readiness.error.code})` : null}</p>
        {props.onReadinessRetry ? (
          <button type="button" className="cm-btn" onClick={props.onReadinessRetry}>Try again</button>
        ) : null}
      </div>
    ) : null;

  return (
    <div ref={wrapRef} style={{ height: '100%', minWidth: 0 }}>{props.shortcutsOpen === true ? <KeyboardCheatsheet surface="code" keymapOverrides={keymapOverrides} onClose={props.onShortcutsClose} onKeymapOverridesChange={applyKeymapOverrides} /> : null}
      <WorkspaceFrame
        layout={layout}
        theme={props.theme}
        viewportWidth={props.viewportWidth}
        activeTaskId={selection.activeTaskId}
        view={selection.view}
        onViewChange={(view) =>
          view === 'conversation' ? actions.setView(view) : actions.showView(view)}
        onLayoutPatch={actions.patchLayout}
        onToggleInspector={toggleInspector}
        onToggleTasks={toggleTasks}
        tasks={props.tasksSlot ?? <FixtureTasksPane />}
        conversation={props.conversationSlot ?? (
          <FixtureConversationPane focusId={props.fallbackFocusId ?? DEFAULT_FIXTURE_FOCUS_ID} />
        )}
        inspector={(
          <SurfaceHost
            panes={panes}
            activeId={selection.panel}
            onActiveChange={actions.setPanel}
            onClose={() => toggleInspector(false)}
            contextSection={contextVisible ? props.contextSection : undefined}
            contextSectionPaneId={props.contextSectionPaneId ??
              panes.find((pane) => pane.label === 'Trace')?.id}
          />
        )}
        header={(
          <>
            <ProfileSwitch profileLabel={props.profileLabel ?? profile}
              seatLabel={props.profileSeatLabel} blockers={props.profileBlockers}
              modeFrozenLabel={props.modeFrozenLabel}
              onProfileChange={props.onProfileChange ? () => {
                props.onProfileChange?.();
                actions.setPanel(props.defaultInspectorPanelId ?? null); // S-09 default surface
              } : undefined} />
            <CommandPaletteHost onOpen={() => { setPaletteInternal(true); props.onCommandPaletteOpen?.(); }}
              open={props.paletteOpen ?? paletteInternal} palette={props.commandPaletteNode ?? <CommandPalette keymapOverrides={keymapOverrides} onExecute={(actionId) => dispatchLocal(actionId)} onClose={() => setPaletteInternal(false)} />} />
            {props.headerExtra}
          </>
        )}
        notice={notice}
        statusSlot={(
          <StatusStack banners={banners} onDismiss={actions.dismissBanner}
            onAction={(actionId) => props.onBannerAction?.(actionId)}>
            {props.bannerStackNode}
          </StatusStack>
        )}
        switcherSlot={props.switcherSlot}
        contextSlot={props.contextSlot}
        runActivitySlot={props.runActivitySlot}
      />
    </div>
  );
}

export function CodeModeRoot(props: CodeModeRootProps) {
  return (
    <CodeStoreProvider
      profile={props.profile}
      storage={props.storage}
      adapter={props.adapter}
      initialLayout={props.initialLayout}
      initialKeymapOverrides={props.initialKeymapOverrides}
      initialSelection={props.initialSelection}
      initialBanners={props.initialBanners}
    >
      <SurfaceStackMount
        fallbackFocusId={props.fallbackFocusId ?? DEFAULT_FIXTURE_FOCUS_ID}
        escapeContext={props.escapeContext}
        onEscapeOutcome={props.onEscapeOutcome}
      >
        <ShellBody {...props} />
      </SurfaceStackMount>
    </CodeStoreProvider>
  );
}
