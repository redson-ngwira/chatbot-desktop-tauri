// Open-document tabs (F-03/F-04/F-08/F-18). Preview semantics live
// in openTabsModel: single-click preview cycles, double-click or
// edit promotes, dirty tabs prompt instead of discarding. Every
// open document stays mounted (inactive ones `hidden`) so buffers,
// caret and scroll survive tab and pane switches (F-08) — the host
// hides this pane, it never unmounts it. Keyboard: the strip
// consumes the K6 roving contract from shell RegionLayout
// (arrows move + activate) — keyboard owns semantics, this is the
// consumer. External opens (chat/trace/diff/quick-open/tree) arrive
// as the `reveal` prop; `onReveal` forwards the line request to the
// tree/viewer composition (F-04).

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { rovingTabIndex } from '../shell/RegionLayout.ts';
import {
  activateTab, closeTab, decideClose, markTabDirty, openTab, promoteTab, tabLabel,
  type OpenTab, type TabsState,
} from './openTabsModel.ts';
import './files.css';

export interface RevealRequest {
  path: string;
  line?: number | null;
  /** Pin as permanent instead of preview (diff/trace opens). */
  preview?: boolean;
  /** Bump to re-fire the same reveal. */
  nonce: number;
}

export interface TabRenderHelpers {
  /** Editor/viewer reports dirty state (edit promotes preview, F-03). */
  setDirty(path: string, dirty: boolean): void;
  /** Activate + reveal the requested line in this tab's document. */
  revealLine(path: string, line: number): void;
}

export interface OpenTabsProps {
  /** Controlled state; internal state is used when omitted. */
  tabs?: readonly OpenTab[];
  activePath?: string | null;
  onTabsChange?(state: TabsState): void;
  onActiveChange?(path: string | null): void;
  /** External open/reveal (chat, trace, diff, quick-open, tree). */
  reveal?: RevealRequest | null;
  onReveal?(path: string, line?: number | null): void;
  /** Whether a project root is open (F-18 empty states). */
  hasRoot?: boolean;
  onOpenFolder?(): void;
  onQuickOpen?(): void;
  renderDocument(tab: OpenTab, helpers: TabRenderHelpers): ReactNode;
}

export function OpenTabs(props: OpenTabsProps) {
  const controlled = props.tabs !== undefined;
  const [internal, setInternal] = useState<TabsState>({ tabs: [], activePath: null });
  const state: TabsState = controlled
    ? { tabs: [...(props.tabs ?? [])], activePath: props.activePath ?? null }
    : internal;
  const [pendingClose, setPendingClose] = useState<string | null>(null);
  const [lines, setLines] = useState<Record<string, number>>({});
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const lastRevealNonce = useRef<number | null>(null);

  const apply = (next: TabsState) => {
    if (!controlled) setInternal(next);
    props.onTabsChange?.(next);
    if (next.activePath !== state.activePath) props.onActiveChange?.(next.activePath);
  };

  const helpers: TabRenderHelpers = {
    setDirty: (path, dirty) => apply(markTabDirty(state, path, dirty)),
    revealLine: (path, line) => setLines((prev) => ({ ...prev, [path]: line })),
  };

  useEffect(() => {
    const reveal = props.reveal;
    if (reveal == null || reveal.nonce === lastRevealNonce.current) return;
    lastRevealNonce.current = reveal.nonce;
    apply(openTab(state, reveal.path, { preview: reveal.preview ?? true }));
    if (reveal.line != null) {
      setLines((prev) => ({ ...prev, [reveal.path]: reveal.line as number }));
    }
    props.onReveal?.(reveal.path, reveal.line ?? null);
    // apply/state are render-scoped; the nonce is the re-fire guard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.reveal]);

  const requestClose = (path: string) => {
    const decision = decideClose(state, path);
    if (!decision.allowed) {
      setPendingClose(path);
      return;
    }
    setPendingClose(null);
    apply(closeTab(state, path));
  };

  const onStripKeyDown = (event: React.KeyboardEvent) => {
    const index = state.tabs.findIndex((t) => t.path === state.activePath);
    if (index < 0) return;
    const next = rovingTabIndex(index, event.key, state.tabs.length);
    if (next === index || next < 0) return;
    event.preventDefault();
    const target = state.tabs[next];
    if (target !== undefined) {
      apply(activateTab(state, target.path));
      tabRefs.current.get(target.path)?.focus({ preventScroll: true });
    }
  };

  if (state.tabs.length === 0) {
    return (
      <div className="cm-files-empty">
        {props.hasRoot === true ? (
          <>
            <p>No file is open in this task yet.</p>
            {props.onQuickOpen !== undefined ? (
              <button type="button" className="cm-files-btn cm-files-btn--primary" onClick={props.onQuickOpen}>
                Quick open a file…
              </button>
            ) : null}
          </>
        ) : (
          <>
            <p><strong>Open a project file</strong> — files live inside a project folder.</p>
            {props.onOpenFolder !== undefined ? (
              <button type="button" className="cm-files-btn cm-files-btn--primary" onClick={props.onOpenFolder}>
                Open folder
              </button>
            ) : null}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="cm-files-tabs-wrap">
      <div className="cm-files-tabstrip" role="tablist" aria-label="Open files"
        onKeyDown={onStripKeyDown}>
        {state.tabs.map((tab) => {
          const selected = tab.path === state.activePath;
          return (
            <div key={tab.path} className={`cm-files-tab${selected ? ' cm-files-tab--active' : ''}${tab.preview ? ' cm-files-tab--preview' : ''}`}>
              <button type="button" role="tab" id={`cm-filetab-${tab.path}`}
                aria-selected={selected} aria-controls={`cm-filepane-${tab.path}`}
                tabIndex={selected ? 0 : -1}
                className="cm-files-tab-label"
                title={tab.preview ? `${tab.path} (preview)` : tab.path}
                ref={(el) => {
                  if (el) tabRefs.current.set(tab.path, el);
                  else tabRefs.current.delete(tab.path);
                }}
                onClick={() => apply(activateTab(state, tab.path))}
                onDoubleClick={() => apply(promoteTab(state, tab.path))}>
                <span className="cm-files-tab-name">{tabLabel(tab.path)}</span>
                {tab.dirty ? (
                  <span className="cm-files-tab-dirty" aria-label="Unsaved changes"> ●</span>
                ) : null}
              </button>
              <button type="button" className="cm-files-tab-close"
                aria-label={`Close ${tabLabel(tab.path)}`} title="Close tab"
                onClick={() => requestClose(tab.path)}>
                ×
              </button>
            </div>
          );
        })}
      </div>
      {pendingClose !== null ? (
        <div className="cm-files-confirm" role="alertdialog" aria-label="Unsaved changes">
          <p>
            <strong>{tabLabel(pendingClose)}</strong> has unsaved changes that are not staged.
            Discarding closes the tab and drops the buffer.
          </p>
          <span className="cm-files-spacer" />
          <button type="button" className="cm-files-btn" onClick={() => setPendingClose(null)}>
            Keep editing
          </button>
          <button type="button" className="cm-files-btn cm-files-btn--danger"
            onClick={() => {
              const path = pendingClose;
              // Explicit discard: clear dirty via the model, then close.
              apply(closeTab(markTabDirty(state, path, false), path));
              setPendingClose(null);
            }}>
            Discard and close
          </button>
        </div>
      ) : null}
      {state.tabs.map((tab) => {
        const selected = tab.path === state.activePath;
        const line = lines[tab.path];
        return (
          <section key={tab.path} role="tabpanel" id={`cm-filepane-${tab.path}`}
            aria-labelledby={`cm-filetab-${tab.path}`} hidden={!selected}
            className="cm-files-pane" data-go-line={line ?? ''}>
            {props.renderDocument(tab, helpers)}
          </section>
        );
      })}
    </div>
  );
}
