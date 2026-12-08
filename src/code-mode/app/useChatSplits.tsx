import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CodeDataSource, SessionItem } from './data.ts';
import SplitPane from './SplitPane.tsx';
import type { ComposerSendContext } from '../composer/Composer.tsx';
import { sendableAttachmentIds } from '../composer/composerLogic.ts';
import {
  closeLeaf, findLeaf, leaves, makeLeaf, setLeafSession, splitLeaf,
  type SplitTree,
} from './splitModel.ts';

export interface UseChatSplitsArgs {
  data: CodeDataSource;
  /** Current session list (for leaf titles). */
  sessions: SessionItem[];
  initialSessionId: string | null;
  /** Fired when a leaf gains a newly created session (create-on-send). */
  onSessionCreated(sessionId: string): void;
  /** Fired before any split so the host can close the right pane. */
  onBeforeSplit(): void;
  /** Ctrl/Cmd+Shift+E handler (host archives the active session). */
  onArchiveShortcut?: () => void;
  /** /canvas sends in split panes open the Canvas pane. */
  onOpenCanvas?: () => void;
  /** Browser-artifact cards in split panes open the Browser pane. */
  onOpenBrowser?: () => void;
  /** False while e.g. a rename input owns the keyboard. */
  shortcutsEnabled?: boolean;
}

export interface ChatSplits {
  splitActive: boolean;
  focusedLeafId: string;
  setFocusedLeafId(id: string): void;
  /** Point the focused leaf at a session (select/back/forward/fork). */
  assignFocused(sessionId: string | null): void;
  /** Split the focused leaf, focusing the new empty pane. */
  openSplit(dir: 'row' | 'col'): void;
  closeLeafById(leafId: string): void;
  /** Render the split tree (only meaningful when splitActive). */
  renderTree(): ReactNode;
}

/**
 * Split-pane state for the chat column (screenshots 01_04_04+):
 * a binary tree of independent agent panes. Starts as a single
 * "main" leaf bound to the active session; Split Right/Down grows
 * the grid, closing the last extra leaf collapses back to single.
 */
export function useChatSplits({
  data, sessions, initialSessionId, onSessionCreated, onBeforeSplit,
  onArchiveShortcut, onOpenCanvas, onOpenBrowser, shortcutsEnabled = true,
}: UseChatSplitsArgs): ChatSplits {
  const [tree, setTree] = useState<SplitTree>(() => makeLeaf('main', initialSessionId));
  const [focusedLeafId, setFocusedLeafId] = useState('main');
  const leafCounter = useRef(0);

  const splitActive = leaves(tree).length > 1;

  function nextLeafId(): string {
    leafCounter.current += 1;
    return `leaf-${leafCounter.current}`;
  }

  function assignFocused(sessionId: string | null): void {
    setTree((t) => setLeafSession(t, focusedLeafId, sessionId));
  }

  function splitLeafById(leafId: string, dir: 'row' | 'col'): void {
    onBeforeSplit();
    const newId = nextLeafId();
    setTree((t) => splitLeaf(t, leafId, dir, makeLeaf(newId, null)));
    setFocusedLeafId(newId);
  }

  function openSplit(dir: 'row' | 'col'): void {
    splitLeafById(focusedLeafId, dir);
  }

  // Split/archive shortcuts (overflow-menu hints): Ctrl/Cmd+D splits
  // right, Ctrl/Cmd+Shift+D splits down, Ctrl/Cmd+Shift+E archives.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || !shortcutsEnabled) return;
      const key = e.key.toLowerCase();
      if (key === 'd' && e.shiftKey) {
        e.preventDefault();
        splitLeafById(focusedLeafId, 'col');
      } else if (key === 'd') {
        e.preventDefault();
        splitLeafById(focusedLeafId, 'row');
      } else if (key === 'e' && e.shiftKey) {
        e.preventDefault();
        onArchiveShortcut?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function closeLeafById(leafId: string): void {
    const next = closeLeaf(tree, leafId);
    if (next === null) {
      setTree(makeLeaf('main', initialSessionId));
      setFocusedLeafId('main');
      return;
    }
    setTree(next);
    if (!findLeaf(next, focusedLeafId)) {
      setFocusedLeafId(leaves(next)[0]?.id ?? 'main');
    }
  }

  function leafSend(leafId: string, text: string, ctx: ComposerSendContext): void {
    const leaf = findLeaf(tree, leafId);
    let sessionId = leaf?.sessionId ?? null;
    if (sessionId === null) {
      const created = data.createSession();
      sessionId = created.id;
      setTree((t) => setLeafSession(t, leafId, sessionId as string));
      setFocusedLeafId(leafId);
      onSessionCreated(sessionId);
    }
    data.send(sessionId, text, { model: ctx.modelId || undefined, mode: ctx.mode, attachmentIds: sendableAttachmentIds(ctx.attachments) });
  }

  function renderNode(node: SplitTree): ReactNode {
    if (node.type === 'group') {
      return (
        <div
          key={`${node.dir}-${node.children.length}-${leaves(node)[0]?.id ?? ''}`}
          className={`cm-split-group cm-split-group--${node.dir}`}
        >
          {node.children.map(renderNode)}
        </div>
      );
    }
    const session = node.sessionId
      ? sessions.find((s) => s.id === node.sessionId) ?? null
      : null;
    return (
      <SplitPane
        key={node.id}
        data={data}
        title={session?.title ?? 'New Agent'}
        hasSession={session !== null}
        messages={node.sessionId ? data.messages(node.sessionId) : []}
        folderName={data.folderName()}
        canClose={leaves(tree).length > 1}
        onFocus={() => setFocusedLeafId(node.id)}
        onSplit={(dir) => splitLeafById(node.id, dir)}
        onClose={() => closeLeafById(node.id)}
        onOpenCanvas={onOpenCanvas}
        onOpenBrowser={onOpenBrowser}
        sessionId={node.sessionId}
        onSend={(text, ctx) => leafSend(node.id, text, ctx)}
      />
    );
  }

  return {
    splitActive,
    focusedLeafId,
    setFocusedLeafId,
    assignFocused,
    openSplit,
    closeLeafById,
    renderTree: () => (
      <div className="cm-split-root">{renderNode(tree)}</div>
    ),
  };
}
