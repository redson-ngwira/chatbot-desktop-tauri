import { useEffect, useRef, useState } from 'react';
import { MousePointer2 } from 'lucide-react';
import {
  BrowserPane, DiffReviewPane, EditorPane, PaneTabs, PlanDocPane, SideChatPane, TerminalPane,
} from '../panes/index.ts';
import { DEFAULT_TABS } from '../panes/fixtures.ts';
import {
  closeOtherTabs, closeTab,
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

export interface PanesHostProps {
  /** Editor selection -> main composer reference chip (owned by CodeApp). */
  onAddToChat?: (chip: ContextChip) => void;
  /** External request to activate a pane kind (e.g. chat "Review" -> Changes). */
  activateSignal?: { kind: PaneKind; nonce: number } | null;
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
 * tab with that selection attached as a reference chip. UI-first
 * fixture state; bridge-backed panes replace the bodies later.
 */
export default function PanesHost({ onAddToChat, activateSignal }: PanesHostProps) {
  const [tabState, setTabState] = useState<TabState>(INITIAL_TABS);
  const [sideChips, setSideChips] = useState<ContextChip[]>([]);
  const seenNonce = useRef(0);

  const active = tabState.tabs.find((t) => t.id === tabState.activeId) ?? tabState.tabs[0];

  useEffect(() => {
    if (!activateSignal || activateSignal.nonce === seenNonce.current) return;
    seenNonce.current = activateSignal.nonce;
    setTabState((s) => {
      const tab = s.tabs.find((t) => t.kind === activateSignal.kind);
      return tab ? { ...s, activeId: tab.id } : s;
    });
  }, [activateSignal]);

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

  function paneBody(kind: PaneKind) {
    switch (kind) {
      case 'editor':
        return (
          <EditorPane
            diff
            selectedNo={73}
            onAddToChat={(ref) => onAddToChat?.(chipFromSelection(ref))}
            onAddToSideChat={addToSideChat}
          />
        );
      case 'diff': return <DiffReviewPane />;
      case 'terminal': return <TerminalPane />;
      case 'browser': return <BrowserPane />;
      case 'plan': return <PlanDocPane />;
      case 'sidechat':
        return (
          <SideChatPane
            chips={sideChips}
            onRemoveChip={(id) => setSideChips((chips) => withoutContextChip(chips, id))}
            onConsumeChips={() => setSideChips([])}
          />
        );
      default: return null;
    }
  }

  return (
    <div className="cm-panes-host">
      <PaneTabs
        tabs={tabState.tabs}
        activeId={active?.id ?? null}
        onSelect={(id) => setTabState((s) => ({ ...s, activeId: id }))}
        onClose={(id) => setTabState((s) => closeTab(s, id))}
        onCloseOthers={(id) => setTabState((s) => closeOtherTabs(s, id))}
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
