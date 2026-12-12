import { useState } from 'react';
import { Columns2, Globe, Monitor, MoreHorizontal, Rows2, X } from 'lucide-react';
import type { ChatMessage, CodeDataSource } from './data.ts';
import MessageList from '../chat/MessageList.tsx';
import AgentContextNotice from '../chat/AgentContextNotice.tsx';
import EmptyChat from '../chat/EmptyChat.tsx';
import Composer, { type ComposerSendContext } from '../composer/Composer.tsx';
import type { ComposerMode } from '../composer/composerLogic.ts';
import type { PlanBuildKind, PlanBuildSource } from '../chat/planBuild.ts';
import './AppbarMenu.css';
import './split.css';

export interface SplitPaneProps {
  data?: CodeDataSource;
  title: string;
  hasSession: boolean;
  messages: ChatMessage[];
  folderName: string;
  canClose: boolean;
  onFocus(): void;
  onSplit(dir: 'row' | 'col'): void;
  onClose(): void;
  onSend(text: string, ctx: ComposerSendContext): void;
  /** Leaf session id for host sending-state (stop button). */
  sessionId?: string | null;
  /** /canvas sends and canvas artifacts open the named target (host-wired). */
  onOpenCanvas?: (file?: string) => void;
  /** Browser-artifact cards open the Browser pane at their url (host-wired). */
  onOpenBrowser?: (url?: string) => void;
  /** Real host send for a PlanCard Build action in this leaf. */
  onBuildPlan?: (kind: PlanBuildKind, plan: PlanBuildSource) => void | Promise<void>;
  /** Host sending state for this leaf's session (Build busy state). */
  planBuilding?: boolean;
}

function paneShortcuts(): { splitCol: string; splitRow: string; close: string } {
  const mac = typeof navigator !== 'undefined'
    && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
  return mac
    ? { splitCol: '⌘⇧D', splitRow: '⌘D', close: '⌘W' }
    : { splitCol: 'Ctrl+Shift+D', splitRow: 'Ctrl+D', close: 'Ctrl+W' };
}

/**
 * One pane of a split chat layout (screenshots 01_04_04+): own header
 * tab + Split Down/Right/Close Panel menu, thread or the split-style
 * empty state (repository selector, Plan/Multitask chips, starters).
 */
export default function SplitPane({
  data, title, hasSession, messages, folderName, canClose,
  onFocus, onSplit, onClose, onSend, onOpenCanvas, onOpenBrowser, onBuildPlan, planBuilding, sessionId,
}: SplitPaneProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [, setVersion] = useState(0); // bump so preview (mock) queue chips rerender without a host notify
  const [seed, setSeed] = useState<{ text: string; mode: ComposerMode; nonce: number }>(
    { text: '', mode: 'code', nonce: 0 },
  );
  const keys = paneShortcuts();
  const empty = !hasSession || messages.length === 0;
  const contextCompaction = sessionId ? data?.contextCompaction?.(sessionId) : undefined;

  const composer = (
    <Composer
      key={`leaf-${seed.nonce}`}
      data={data}
      initialMode={seed.mode}
      initialText={seed.text}
      locationRow={!empty}
      onOpenCanvas={onOpenCanvas}
      externalSending={sessionId ? data?.isSending?.(sessionId) : undefined}
      onStop={() => { if (sessionId) data?.cancel?.(sessionId); }}
      sessionId={sessionId}
      queuedMessages={sessionId ? data?.queuedMessages?.(sessionId) : undefined}
      onQueueMessage={sessionId && data?.queueMessage ? (text, options) => { const queued = data?.queueMessage?.(sessionId, text, options); setVersion((v) => v + 1); return queued; } : undefined}
      onRemoveQueued={(index) => { if (sessionId) { data?.removeQueuedMessage?.(sessionId, index); setVersion((v) => v + 1); } }}
      onSend={(text, ctx) => onSend(text, ctx)}
    />
  );

  const menuItem = (
    icon: typeof Rows2,
    label: string,
    shortcut: string,
    action: () => void,
    disabled = false,
  ) => {
    const Icon = icon;
    return (
      <button
        type="button"
        className="cm-appmenu-item"
        role="menuitem"
        disabled={disabled}
        onClick={() => { action(); setMenuOpen(false); }}
      >
        <Icon size={15} className="cm-appmenu-icon" aria-hidden="true" />
        <span style={{ flex: 1 }}>{label}</span>
        <span className="cm-appmenu-shortcut">{shortcut}</span>
      </button>
    );
  };

  return (
    <section
      className="cm-split-leaf"
      aria-label={title}
      onMouseDownCapture={onFocus}
    >
      <div className="cm-split-leaf-head">
        <span className="cm-split-tab">
          {hasSession ? <Monitor size={13} aria-hidden="true" /> : null}
          {title}
        </span>
        <span className="cm-split-head-spacer" />
        <span className="cm-appmenu-wrap">
          {menuOpen ? (
            <button
              type="button"
              className="cm-set-menu-backdrop"
              aria-label="Close pane actions"
              onClick={() => setMenuOpen(false)}
            />
          ) : null}
          <button
            type="button"
            className="cm-split-menu-btn"
            aria-label="Pane actions"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <MoreHorizontal size={15} aria-hidden="true" />
          </button>
          {menuOpen ? (
            <div className="cm-appmenu cm-split-menu" role="menu" aria-label="Pane actions">
              {menuItem(Rows2, 'Split Down', keys.splitCol, () => onSplit('col'))}
              {menuItem(Columns2, 'Split Right', keys.splitRow, () => onSplit('row'))}
              {menuItem(X, 'Close Panel', keys.close, onClose, !canClose)}
            </div>
          ) : null}
        </span>
      </div>

      {empty ? (
        <EmptyChat
          variant="split"
          folderName={folderName}
          onPlanNewIdea={() =>
            setSeed((s) => ({ ...s, mode: 'plan', nonce: s.nonce + 1 }))}
          onMultitask={() =>
            setSeed((s) => ({ ...s, mode: 'multitask', nonce: s.nonce + 1 }))}
          onSuggestion={(prompt) =>
            setSeed((s) => ({ ...s, text: prompt, nonce: s.nonce + 1 }))}
        >
          {composer}
        </EmptyChat>
      ) : (
        <>
          <div className="cm-thread-scroll">
            <MessageList messages={messages} sessionId={sessionId} onOpenCanvas={onOpenCanvas} onOpenBrowser={onOpenBrowser} onBuildPlan={onBuildPlan} planBuilding={planBuilding} />
          </div>
          <div className="cm-composer-zone">
            {contextCompaction ? <AgentContextNotice notice={contextCompaction} /> : null}
            {(() => {
              const lastBrowser = [...messages].reverse().find((m) => m.kind === 'browser-artifact');
              const url = lastBrowser?.kind === 'browser-artifact' ? lastBrowser.url : undefined;
              return url && onOpenBrowser ? (
                <div className="cm-ctx-chips">
                  <button type="button" className="cm-ctx-chip" onClick={() => onOpenBrowser(url)}>
                    <Globe size={12} aria-hidden="true" />
                    Browser
                  </button>
                </div>
              ) : null;
            })()}
            {composer}
          </div>
        </>
      )}
    </section>
  );
}
