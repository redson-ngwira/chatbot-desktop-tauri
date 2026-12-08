import { useEffect, useRef, useState } from 'react';
import { MousePointer2 } from 'lucide-react';
import {
  BrowserPane, CanvasPane, DiffReviewPane, EditorPane, FilesPane, PaneTabs,
  PlanDocPane, PullRequestsPane, SideChatPane, TerminalPane,
} from '../panes/index.ts';
import { DEFAULT_TABS } from '../panes/fixtures.ts';
import {
  closeOtherTabs, closeTab, fileBaseName,
  type PaneKind, type PaneTab, type SelectionRef, type TabState,
} from '../panes/paneModel.ts';
import {
  withContextChip, withoutContextChip, type ContextChip,
} from '../composer/composerLogic.ts';

const DIFF_TAB: PaneTab = { id: 'tab-diff', label: 'Changes', kind: 'diff' };
const SIDECHAT_TAB: PaneTab = { id: 'tab-sidechat', label: 'New Side Chat', kind: 'sidechat' };

const INITIAL_TABS: TabState = {
  tabs: [DEFAULT_TABS[0], DIFF_TAB, ...DEFAULT_TABS.slice(1)].filter(
    (t): t is PaneTab => t != null,
  ),
  activeId: DEFAULT_TABS[0]?.id ?? null,
};

/** Tabs created on demand when a rail/signal asks for their kind. */
const CREATABLE_TABS: Partial<Record<PaneKind, PaneTab>> = {
  files: { id: 'tab-files', label: 'Files', kind: 'files' },
  canvas: { id: 'tab-canvas', label: 'Canvas', kind: 'canvas' },
  pulls: { id: 'tab-pulls', label: 'Pull Requests', kind: 'pulls' },
  sidechat: SIDECHAT_TAB,
};

export interface PanesHostProps {
  /** Editor selection -> main composer reference chip (owned by CodeApp). */
  onAddToChat?: (chip: ContextChip) => void;
  /** External request to activate a pane kind (e.g. chat "Review" -> Changes). */
  activateSignal?: { kind: PaneKind; nonce: number } | null;
  /** Fired when the last tab closes so the parent can show the rail again. */
  onEmpty?: () => void;
  /** Open Canvas actions land on the created canvas, not the empty state. */
  canvasDemo?: boolean;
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
}

function chipFromSelection(ref: SelectionRef): ContextChip {
  return {
    id: `${ref.file}-${ref.startLine}-${ref.endLine}`,
    file: ref.file,
    startLine: ref.startLine,
    endLine: ref.endLine,
  };
}

/**
 * Right-hand pane host (Cursor agents-window right column): a tab strip
 * over the active pane. "Add to Side Chat" creates/reuses the side-chat
 * tab with that selection attached as a reference chip. Pane bodies
 * are bridge-backed inside Tauri (fixture state outside it).
 */
export default function PanesHost({ onAddToChat, activateSignal, onEmpty, canvasDemo, parentLabel, sideChatTitle, accountId }: PanesHostProps) {
  const [tabState, setTabState] = useState<TabState>(INITIAL_TABS);
  const [sideChips, setSideChips] = useState<ContextChip[]>([]);
  const [sideChatFirstText, setSideChatFirstText] = useState<string | null>(null);
  const [openFilePath, setOpenFilePath] = useState<string | null>(null);
  const seenNonce = useRef(0);

  const active = tabState.tabs.find((t) => t.id === tabState.activeId) ?? tabState.tabs[0];

  useEffect(() => {
    if (!activateSignal || activateSignal.nonce === seenNonce.current) return;
    seenNonce.current = activateSignal.nonce;
    setTabState((s) => {
      const tab = s.tabs.find((t) => t.kind === activateSignal.kind);
      if (tab) return { ...s, activeId: tab.id };
      const creatable = CREATABLE_TABS[activateSignal.kind];
      if (!creatable) return s;
      const idx = s.tabs.findIndex((t) => t.id === s.activeId);
      const tabs = [...s.tabs];
      tabs.splice(idx < 0 ? tabs.length : idx + 1, 0, creatable);
      return { tabs, activeId: creatable.id };
    });
  }, [activateSignal]);

  useEffect(() => {
    if (tabState.tabs.length === 0) onEmpty?.();
  }, [tabState.tabs.length, onEmpty]);

  function addToSideChat(ref: SelectionRef): void {
    setSideChips((chips) => withContextChip(chips, chipFromSelection(ref)));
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

  function paneBody(kind: PaneKind) {
    switch (kind) {
      case 'editor':
        return (
          <EditorPane
            filePath={openFilePath ?? undefined}
            diff
            selectedNo={openFilePath ? undefined : 73}
            onAddToChat={(ref) => onAddToChat?.(chipFromSelection(ref))}
            onAddToSideChat={addToSideChat}
          />
        );
      case 'diff':
        return (
          <DiffReviewPane
            account={accountId ?? undefined}
            onAddToChat={(ref) => onAddToChat?.(chipFromSelection(ref))}
            onAddToSideChat={addToSideChat}
          />
        );
      case 'terminal': return <TerminalPane />;
      case 'browser': return <BrowserPane />;
      case 'plan': return <PlanDocPane />;
      case 'files':
        return (
          <FilesPane
            onOpenFile={(path) => {
              setOpenFilePath(path);
              setTabState((s) => {
                const editor = s.tabs.find((t) => t.kind === 'editor');
                if (!editor) return s;
                return {
                  ...s,
                  tabs: s.tabs.map((t) => (t.id === editor.id ? { ...t, label: fileBaseName(path) } : t)),
                  activeId: editor.id,
                };
              });
            }}
          />
        );
      case 'canvas': return <CanvasPane initialStarted={canvasDemo} />;
      case 'pulls': return <PullRequestsPane />;
      case 'sidechat':
        return (
          <SideChatPane
            chips={sideChips}
            onRemoveChip={(id) => setSideChips((chips) => withoutContextChip(chips, id))}
            onConsumeChips={() => setSideChips([])}
            parentLabel={parentLabel}
            onFirstMessage={(text) => setSideChatFirstText(text)}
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
          if (tab?.kind === 'sidechat') setSideChatFirstText(null);
          setTabState((s) => closeTab(s, id));
        }}
        onCloseOthers={(id) => setTabState((s) => closeOtherTabs(s, id))}
        onNewTabKind={activateOrCreate}
      />
      <div className="cm-panes-host-body">
        {active ? paneBody(active.kind) : (
          <div className="rp-empty">
            <MousePointer2 aria-hidden />
            <span>No pane open</span>
          </div>
        )}
      </div>
    </div>
  );
}
