import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { DevPreview } from '../bridge/ports/devPreview.ts';
import { MousePointer2 } from 'lucide-react';
import {
  BrowserPane, CanvasPane, DiffReviewPane, EditorPane, FilesPane, PaneTabs,
  PlanDocPane, PullRequestsPane, SideChatPane,
} from '../panes/index.ts';
import { DEFAULT_TABS } from '../panes/fixtures.ts';
import {
  closeOtherTabs, closeTab, fileBaseName,
  type PaneKind, type PaneTab, type SelectionRef, type TabState,
} from '../panes/paneModel.ts';
import {
  withContextChip, withoutContextChip, type ContextChip,
} from '../composer/composerLogic.ts';
import type { CodeDataSource } from './data.ts';
import type { MentionFile } from '../composer/MentionMenu.tsx';
import { isTauriAvailable } from '../panes/browserPreview.ts';
import { useWorkspaceState } from './workspaceRoot.ts';
import type { TurnReview } from '../chat/turnChanges.ts';
import TurnReviewPane from '../panes/TurnReviewPane.tsx';
import type { SourceMatchTarget } from '../panes/projectScope.ts';
import { readSessionPane, saveSessionPane } from './sessionPaneStorage.ts';
import { resolvePlanHandoff } from './planHandoff.ts';

const TerminalPane = lazy(() => import('../panes/TerminalPane.tsx').then((module) => ({ default: module.TerminalPane })));

const DIFF_TAB: PaneTab = { id: 'tab-diff', label: 'Changes', kind: 'diff' };
const SIDECHAT_TAB: PaneTab = { id: 'tab-sidechat', label: 'New Side Chat', kind: 'sidechat' };

/**
 * Boot tabs. Outside Tauri (browser preview) the fixture default set
 * renders unchanged. Inside Tauri the boot set must not claim fixture
 * files/plans: the editor tab is a generic "Editor" (its pane shows
 * "Select a file" until a real file opens and relabels the tab), and
 * the terminal/plan tabs carry generic labels, never fixture names.
 */
function initialTabs(): TabState {
  if (!isTauriAvailable()) {
    return {
      tabs: [DEFAULT_TABS[0], DIFF_TAB, ...DEFAULT_TABS.slice(1)].filter(
        (t): t is PaneTab => t != null,
      ),
      activeId: DEFAULT_TABS[0]?.id ?? null,
    };
  }
  return { tabs: [], activeId: null };
}

/** Tabs created on demand when a rail/signal asks for their kind. Boot kinds
 * are included so an artifact target still opens its pane after the boot
 * tab was closed; an existing tab of the kind always wins (find-first). */
const CREATABLE_TABS: Partial<Record<PaneKind, PaneTab>> = {
  editor: { id: 'tab-editor', label: 'Editor', kind: 'editor' },
  diff: DIFF_TAB,
  terminal: { id: 'tab-terminal', label: 'Terminal', kind: 'terminal' },
  plan: { id: 'tab-plan', label: 'Plan', kind: 'plan' },
  browser: { id: 'tab-browser', label: 'Browser', kind: 'browser' },
  files: { id: 'tab-files', label: 'Files', kind: 'files' },
  canvas: { id: 'tab-canvas', label: 'Canvas', kind: 'canvas' },
  pulls: { id: 'tab-pulls', label: 'Pull Requests', kind: 'pulls' },
  sidechat: SIDECHAT_TAB,
};

export interface PanesHostProps {
  visible?: boolean;
  storageSession?: string;
  workspace?: string;

  /** Editor selection -> main composer reference chip (owned by CodeApp). */
  onAddToChat?: (chip: ContextChip) => void;
  /** External request to activate a pane kind, with an optional real target:
   * browser url, or project-relative file path for the editor. */
  activateSignal?: { kind: PaneKind; nonce: number; target?: string; line?: number; sessionId?: string; workspace?: string } | null;
  /** Fired when the last tab closes so the parent can show the rail again. */
  onEmpty?: () => void;
  /** Open Canvas actions land on the created canvas, not the empty state. */
  canvasDemo?: boolean;
  onNewCanvas?: () => void;
  /** Parent chat title for the side-chat footer ("Side Chat · <parent>"). */
  parentLabel?: string;
  /**
   * Captured account id (HostApp -> CodeApp) threaded to DiffReviewPane
   * so its journal read/ops scope under the run account. Null/omitted
   * keeps the pane's 'agent-pane' fallback (tests/storybook).
   */
  accountId?: string | null;
  /** Side-chat tab title once known (follows the first side-chat message). */
  sideChatTitle?: string;
  /** Shared CodeDataSource for SideChatPane (real send/models); absent = preview-only. */
  data?: CodeDataSource;
  onSendBrowserAnnotations?: (text: string) => Promise<void>;
  turnReview?: TurnReview;
  onOpenWorkspaceChanges?: () => void;
  /**
   * Plan document key (agent_plan_get/save). CodeApp threads the active
   * session id so real plans key to that session; when omitted, a stable
   * pane-local id is used (browser preview/tests).
   */
  planSessionId?: string;
  latestPlanDocument?: string;
  /** Real @-mention files for the side-chat composer; absent keeps Composer's fallback. */
  mentionFiles?: MentionFile[];
  devPreview?: DevPreview;
  onStopDevPreview?: (preview: DevPreview) => Promise<void>;
}

const PLAN_SESSION_STORAGE_KEY = 'redchats.plan.sessionId';

/**
 * Stable pane-local fallback plan key (browser preview/tests only).
 * Inside the desktop app CodeApp supplies the active session id, which
 * takes precedence at render time.
 */
function stablePlanSessionId(): string {
  try {
    const existing = localStorage.getItem(PLAN_SESSION_STORAGE_KEY);
    if (existing) return existing;
    const hex = (n: number) =>
      Array.from(crypto.getRandomValues(new Uint8Array(n)))
        .map((b) => b.toString(16).padStart(2, '0')).join('');
    const id = `plan-pane-${hex(8)}`;
    localStorage.setItem(PLAN_SESSION_STORAGE_KEY, id);
    return id;
  } catch {
    return 'plan-pane';
  }
}

export function chipFromSelection(ref: SelectionRef, referenceOnly = false): ContextChip {
  return {
    id: `${ref.file}-${ref.startLine}-${ref.endLine}`,
    file: ref.file,
    startLine: ref.startLine,
    endLine: ref.endLine,
    referenceOnly,
  };
}

/**
 * Right-hand pane host (Cursor agents-window right column): a tab strip
 * over the active pane. "Add to Side Chat" creates/reuses the side-chat
 * tab with that selection attached as a reference chip. Pane bodies
 * are bridge-backed inside Tauri (fixture state outside it).
 */
export default function PanesHost({ visible = true, storageSession, workspace, onAddToChat, activateSignal, onEmpty, canvasDemo, onNewCanvas, parentLabel, sideChatTitle, accountId, data, mentionFiles, onSendBrowserAnnotations, turnReview, onOpenWorkspaceChanges, latestPlanDocument, planSessionId: planSessionIdProp, devPreview, onStopDevPreview }: PanesHostProps) {
  const [tabState, setTabState] = useState<TabState>(() => (storageSession && readSessionPane(accountId, storageSession).tabs) || initialTabs());
  const [sideChips, setSideChips] = useState<ContextChip[]>([]);
  const [sideChatPrompt, setSideChatPrompt] = useState<{ text: string; nonce: number }>();
  const [sideChatFirstText, setSideChatFirstText] = useState<string | null>(null);
  const [openFilePath, setOpenFilePath] = useState<string | null>(() => storageSession ? readSessionPane(accountId, storageSession).editorFile ?? null : null);
  const [sourceMatch, setSourceMatch] = useState<SourceMatchTarget>();
  const { root: workspaceRoot } = useWorkspaceState();
  const [directoryTarget, setDirectoryTarget] = useState<{ path: string; nonce: number; root: string | null } | null>(null);
  const [browserSlot, setBrowserSlot] = useState(0);
  const [browserUrl, setBrowserUrl] = useState<string | null>(() => storageSession ? readSessionPane(accountId, storageSession).browserUrl ?? null : null);
  const [canvasTarget, setCanvasTarget] = useState<{ path?: string; workspace?: string; nonce: number }>();
  const [panePlanId] = useState(stablePlanSessionId);
  const planSessionId = planSessionIdProp ?? panePlanId;
  const [planTarget, setPlanTarget] = useState<{ session: string; document?: string } | null>(null);
  const seenNonce = useRef(0);

  const active = tabState.tabs.find((t) => t.id === tabState.activeId) ?? tabState.tabs[0];

  useEffect(() => {
    if (!visible || !activateSignal || activateSignal.nonce === seenNonce.current) return;
    seenNonce.current = activateSignal.nonce;
    if (activateSignal.kind === 'sidechat' && activateSignal.target) {
      setSideChatPrompt({ text: activateSignal.target, nonce: activateSignal.nonce });
    }
    // Artifact targets are real state, not generic pane opens.
    // Re-opening the URL the browser tab already shows only focuses
    // the tab (Cursor's Open Browser pill semantics) — no remount,
    // no reload, no forced navigation away from the current page.
    if (activateSignal.kind === 'browser' && activateSignal.target) {
      const hasBrowserTab = tabState.tabs.some((t) => t.kind === 'browser');
      if (!hasBrowserTab || browserUrl !== activateSignal.target) {
        setBrowserUrl(activateSignal.target);
        setBrowserSlot(activateSignal.nonce);
      }
    }
    if (activateSignal.kind === 'canvas') {
      setCanvasTarget({ path: activateSignal.target, nonce: activateSignal.nonce, workspace: activateSignal.workspace });
    }
    if (activateSignal.kind === 'editor' && activateSignal.target) {
      setOpenFilePath(activateSignal.target);
      const { line, sessionId, nonce } = activateSignal;
      setSourceMatch(line && sessionId ? { line, sessionId, nonce } : undefined);
    }
    if (activateSignal.kind === 'files' && activateSignal.target) {
      setDirectoryTarget({ path: activateSignal.target, nonce: activateSignal.nonce, root: workspace ?? workspaceRoot });
    }
    if (activateSignal.kind === 'plan') {
      setPlanTarget({ session: planSessionId, document: activateSignal.target });
    }
    setTabState((s) => {
      const tab = s.tabs.find((t) => t.kind === activateSignal.kind);
      if (tab) return {
        ...s,
        activeId: tab.id,
        tabs: tab.kind === 'editor' && activateSignal.target
          ? s.tabs.map((entry) => entry.id === tab.id ? { ...entry, label: fileBaseName(activateSignal.target!) } : entry)
          : s.tabs,
      };
      const creatable = CREATABLE_TABS[activateSignal.kind];
      if (!creatable) return s;
      const idx = s.tabs.findIndex((t) => t.id === s.activeId);
      const tabs = [...s.tabs];
      const label = creatable.kind === 'editor' && activateSignal.target
        ? fileBaseName(activateSignal.target)
        : creatable.label;
      tabs.splice(idx < 0 ? tabs.length : idx + 1, 0, { ...creatable, label });
      return { tabs, activeId: creatable.id };
    });
  }, [activateSignal, visible, workspace, workspaceRoot, planSessionId]);

  useEffect(() => {
    if (storageSession) saveSessionPane(accountId, storageSession, {
      tabs: tabState, browserUrl: browserUrl ?? undefined, editorFile: openFilePath ?? undefined,
    });
  }, [accountId, storageSession, tabState, browserUrl, openFilePath]);

  function addToSideChat(ref: SelectionRef, referenceOnly = false): void {
    setSideChips((chips) => withContextChip(chips, chipFromSelection(ref, referenceOnly)));
    setTabState((s) => {
      if (s.tabs.some((t) => t.kind === 'sidechat')) {
        return { ...s, activeId: SIDECHAT_TAB.id };
      }
      const idx = s.tabs.findIndex((t) => t.id === s.activeId);
      const tabs = [...s.tabs];
      tabs.splice(idx < 0 ? tabs.length : idx + 1, 0, SIDECHAT_TAB);
      return { tabs, activeId: SIDECHAT_TAB.id };
    });
  }

  /** Open a real file in the editor tab (files pane + artifact targets). */
  function openFileInEditor(path: string): void {
    setOpenFilePath(path);
    setSourceMatch(undefined);
    setTabState((s) => {
      const editor = s.tabs.find((t) => t.kind === 'editor');
      if (!editor) {
        const tab: PaneTab = { id: 'tab-editor', kind: 'editor', label: fileBaseName(path) };
        return { tabs: [...s.tabs, tab], activeId: tab.id };
      }
      return {
        ...s,
        tabs: s.tabs.map((t) => (t.id === editor.id ? { ...t, label: fileBaseName(path) } : t)),
        activeId: editor.id,
      };
    });
  }

  /** New-tab menu: activate the kind's tab, creating it when needed. */
  function activateOrCreate(kind: PaneKind): void {
    setTabState((s) => {
      const existing = s.tabs.find((t) => t.kind === kind);
      if (existing) return { ...s, activeId: existing.id };
      const creatable = CREATABLE_TABS[kind];
      if (!creatable) return s;
      const idx = s.tabs.findIndex((t) => t.id === s.activeId);
      const tabs = [...s.tabs];
      tabs.splice(idx < 0 ? tabs.length : idx + 1, 0, creatable);
      return { tabs, activeId: creatable.id };
    });
  }

  const [openedTerminal, setOpenedTerminal] = useState(false);
  const terminalActive = active?.kind === 'terminal';
  useEffect(() => {
    if (visible && terminalActive) setOpenedTerminal(true);
  }, [terminalActive, visible]);

  function paneBody(kind: PaneKind) {
    switch (kind) {
      case 'editor':
        return (
          <EditorPane workspace={workspace}
            filePath={openFilePath ?? undefined}
            onOpenPath={openFileInEditor}
            sourceMatch={sourceMatch}
            activeSessionId={planSessionIdProp}
            diff
            selectedNo={openFilePath ? undefined : 73}
            onAddToChat={(ref) => onAddToChat?.(chipFromSelection(ref))}
            onAddToSideChat={addToSideChat}
          />
        );
      case 'diff':
        if (turnReview) return (
          <TurnReviewPane key={planSessionIdProp} review={turnReview} sessionId={planSessionIdProp} onOpenFile={openFileInEditor}
            onOpenWorkspaceChanges={onOpenWorkspaceChanges} />
        );
        return (
          <DiffReviewPane workspace={workspace}
            account={accountId ?? undefined}
            onAddToChat={(ref) => onAddToChat?.(chipFromSelection(ref, true))}
            onAddToSideChat={(ref) => addToSideChat(ref, true)}
          />
        );
      case 'terminal': return null;
      case 'browser': return visible ? (
        <BrowserPane
          key={browserSlot}
          initialUrl={browserUrl ?? undefined}
          onAddressChange={setBrowserUrl}
          onTitle={(title) => {
            // Tab label from the live page title (Cursor: `NSNX — :8000`).
            let label = title;
            try {
              const parsed = new URL(browserUrl ?? '');
              if (parsed.port) label = `${title} — :${parsed.port}`;
            } catch { /* keep bare title */ }
            setTabState((s) => ({
              ...s,
              tabs: s.tabs.map((t) => t.kind === 'browser' ? { ...t, label } : t),
            }));
          }}
          conversation={planSessionIdProp}
          devPreview={devPreview}
          onStopDevPreview={onStopDevPreview}
          onSendAnnotations={onSendBrowserAnnotations}
        />
      ) : null;
      case 'plan': {
        const document = (planTarget?.session === planSessionId ? planTarget.document : undefined) ?? latestPlanDocument;
        return (
        <PlanDocPane
          key={document ?? planSessionId}
          sessionId={planSessionId}
          documentId={document}
          repoName={(workspace ?? workspaceRoot)?.split('/').filter(Boolean).pop()}
          building={Boolean(planSessionId && data?.isSending?.(planSessionId))}
          onTitle={(planTitle) => setTabState((s) => ({
            ...s,
            tabs: s.tabs.map((t) => t.kind === 'plan' ? { ...t, label: planTitle } : t),
          }))}
          onBuild={data && planSessionId ? async (kind, plan) => {
            const { prompt, planBuild } = await resolvePlanHandoff(plan, kind);
            data.send(planSessionId, prompt, { mode: 'code', titleText: `Build ${plan.title}`, planBuild });
          } : undefined}
        />
        );
      }
      case 'files':
        return (
          <FilesPane workspace={workspace} directoryTarget={directoryTarget} onOpenFile={openFileInEditor} />
        );
      case 'canvas': return <CanvasPane key={canvasTarget?.nonce ?? 'canvas'} initialStarted={canvasDemo}
        initialPath={canvasTarget?.path} workspace={canvasTarget?.workspace ?? workspace} onCreate={onNewCanvas}
        onFeedback={data && planSessionIdProp ? async (text, opts) => {
          if (data.isSending?.(planSessionIdProp)) {
            if (!data.queueMessage) throw new Error('Wait for the current turn to finish.');
            await data.queueMessage(planSessionIdProp, text, { mode: 'code', steer: true, attachmentIds: opts?.attachmentIds });
          } else {
            data.send(planSessionIdProp, text, { mode: 'code', titleText: 'Canvas feedback', attachmentIds: opts?.attachmentIds });
          }
        } : undefined}
      />;
      case 'pulls': return <PullRequestsPane />;
      case 'sidechat':
        return (
          <SideChatPane
            parentSessionId={planSessionIdProp} accountId={accountId} workspace={workspace}
            initialPrompt={sideChatPrompt}
            data={data}
            files={mentionFiles}
            chips={sideChips}
            onRemoveChip={(id) => setSideChips((chips) => withoutContextChip(chips, id))}
            onConsumeChips={() => setSideChips([])}
            parentLabel={parentLabel}
            onFirstMessage={(text) => setSideChatFirstText(text)}
            onOpenCanvas={(file) => {
              setCanvasTarget((current) => ({ path: file, nonce: (current?.nonce ?? 0) + 1 }));
              activateOrCreate('canvas');
            }}
          />
        );
      default: return null;
    }
  }

  return (
    <div className="cm-panes-host">
      <PaneTabs
        tabs={tabState.tabs.map((t) =>
          t.kind === 'sidechat'
            ? { ...t, label: sideChatTitle ?? sideChatFirstText ?? t.label }
            : t)}
        activeId={active?.id ?? null}
        onSelect={(id) => setTabState((s) => ({ ...s, activeId: id }))}
        onClose={(id) => {
          const tab = tabState.tabs.find((t) => t.id === id);
          if (tab?.kind === 'sidechat') { setSideChatFirstText(null); setSideChatPrompt(undefined); }
          const next = closeTab(tabState, id);
          if (storageSession) saveSessionPane(accountId, storageSession, { tabs: next });
          setTabState(next);
          if (next.tabs.length === 0) onEmpty?.();
        }}
        onCloseOthers={(id) => setTabState((s) => closeOtherTabs(s, id))}
        onNewTabKind={activateOrCreate}
      />
      <div className="cm-panes-host-body">
        {(terminalActive || openedTerminal) && tabState.tabs.some((tab) => tab.kind === 'terminal') ? (
          <div className="cm-panes-retained" hidden={!terminalActive}>
            <Suspense fallback={<div role="status">Opening terminal…</div>}>
              <TerminalPane visible={visible && terminalActive} workspace={workspace} accountId={accountId} sessionId={storageSession} />
            </Suspense>
          </div>
        ) : null}
        {tabState.tabs.some((tab) => tab.kind === 'sidechat') ? (
          <div className="cm-panes-retained" hidden={active?.kind !== 'sidechat'}>{paneBody('sidechat')}</div>
        ) : null}
        {active ? (visible && active.kind !== 'sidechat' ? paneBody(active.kind) : null) : (
          <div className="rp-empty">
            <MousePointer2 aria-hidden />
            <span>No pane open</span>
          </div>
        )}
      </div>
    </div>
  );
}
