import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CodeDataSource, SessionItem } from './data.ts';
import SplitPane from './SplitPane.tsx';
import type { ComposerSendContext } from '../composer/Composer.tsx';
import { augmentSendText, workspaceContextFiles, sendableAttachmentIds } from '../composer/composerLogic.ts';
import type { PlanBuildKind, PlanBuildSource } from '../chat/planBuild.ts';
import { resolvePlanHandoff } from './planHandoff.ts';
import type { CodeSendOptions } from './sendTarget.ts';
import {
  closeLeaf, findLeaf, leaves, makeLeaf, mapLeaves, setLeafSession, splitLeaf,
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
  /** /canvas sends and canvas artifacts in split panes open the named target. */
  onOpenCanvas?: (file?: string) => void;
  /** Browser-artifact cards in split panes open the Browser pane at their url. */
  onOpenBrowser?: (url?: string) => void;
  /** False while e.g. a rename input owns the keyboard. */
  shortcutsEnabled?: boolean;
}

export interface ChatSplits {
  splitActive: boolean;
  focusedLeafId: string;
  setFocusedLeafId(id: string): void;
  /** Point the focused leaf at a session (select/back/forward/fork). */
  assignFocused(sessionId: string | null): void;
  forgetSession(sessionId: string): void;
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

  function forgetSession(sessionId: string): void {
    setTree((tree) => mapLeaves(tree, (leaf) =>
      leaf.sessionId === sessionId ? { ...leaf, sessionId: null } : leaf));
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

  /** Leaf session id, creating and focusing a session when the leaf has none. */
  function ensureLeafSession(leafId: string): string {
    const existing = findLeaf(tree, leafId)?.sessionId;
    if (existing) return existing;
    const created = data.createSession();
    setTree((t) => setLeafSession(t, leafId, created.id));
    setFocusedLeafId(leafId);
    onSessionCreated(created.id);
    return created.id;
  }

  function leafSend(leafId: string, text: string, ctx: ComposerSendContext): void {
    const sessionId = ensureLeafSession(leafId);
    // Same send seam as the main column: mode/@chips/done attachments ride
    // in the prompt; action (incl. queue-or-steer) rides in typed options.
    const prompt = augmentSendText(text, { mode: ctx.mode, chips: ctx.chips, attachments: ctx.attachments });
    const opts: CodeSendOptions = {
      model: ctx.modelId || undefined, mode: ctx.mode,
      attachmentIds: sendableAttachmentIds(ctx.attachments),
      action: ctx.action, chips: ctx.chips, contextFiles: workspaceContextFiles(ctx.chips), titleText: text,
    };
    data.send(sessionId, prompt, opts);
  }

  async function leafBuildPlan(leafId: string, kind: PlanBuildKind, plan: PlanBuildSource): Promise<void> {
    const sessionId = ensureLeafSession(leafId);
    const { prompt: text, planBuild } = await resolvePlanHandoff(plan, kind);
    const opts: CodeSendOptions = { mode: 'code', titleText: text, planBuild };
    data.send(sessionId, text, opts);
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
        onBuildPlan={(kind, plan) => leafBuildPlan(node.id, kind, plan)}
        planBuilding={node.sessionId ? data.isSending?.(node.sessionId) : undefined}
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
    forgetSession,
    openSplit,
    closeLeafById,
    renderTree: () => (
      <div className="cm-split-root">{renderNode(tree)}</div>
    ),
  };
}
