import { useState } from 'react';
import { MousePointer2 } from 'lucide-react';
import {
  BrowserPane, DiffReviewPane, EditorPane, PaneTabs, PlanDocPane, TerminalPane,
} from '../panes/index.ts';
import { DEFAULT_TABS } from '../panes/fixtures.ts';
import {
  closeOtherTabs, closeTab, type PaneKind, type PaneTab, type TabState,
} from '../panes/paneModel.ts';

// Right-hand pane host (Cursor agents-window right column): a tab strip
// over the active pane. UI-first fixture state — the bridge-backed
// editor/terminal/preview wiring replaces the pane bodies later.
const DIFF_TAB: PaneTab = { id: 'tab-diff', label: 'Changes', kind: 'diff' };

const INITIAL_TABS: TabState = {
  tabs: [DEFAULT_TABS[0], DIFF_TAB, ...DEFAULT_TABS.slice(1)].filter(
    (t): t is PaneTab => t != null,
  ),
  activeId: DEFAULT_TABS[0]?.id ?? null,
};

function PaneBody({ kind }: { kind: PaneKind }) {
  switch (kind) {
    case 'editor': return <EditorPane diff selectedNo={73} />;
    case 'diff': return <DiffReviewPane />;
    case 'terminal': return <TerminalPane />;
    case 'browser': return <BrowserPane />;
    case 'plan': return <PlanDocPane />;
    default: return null;
  }
}

export default function PanesHost() {
  const [tabState, setTabState] = useState<TabState>(INITIAL_TABS);
  const active = tabState.tabs.find((t) => t.id === tabState.activeId) ?? tabState.tabs[0];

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
        {active ? <PaneBody kind={active.kind} /> : (
          <div className="rp-empty">
            <MousePointer2 aria-hidden />
            <span>No pane open</span>
          </div>
        )}
      </div>
    </div>
  );
}
