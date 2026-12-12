import { useEffect, useState } from 'react';
import { MessageCircle, Monitor } from 'lucide-react';
import type { ChatMessage, CodeDataSource } from '../app/data.ts';
import { DATA_CHANGED_EVENT } from '../app/agentWire.ts';
import MessageList from '../chat/MessageList.tsx';
import ApprovalCard from '../app/ApprovalCard.tsx';
import type { TauriDataSource } from '../app/tauriDataSource.ts';
import { readSessionPane, saveSessionPane } from '../app/sessionPaneStorage.ts';
import Composer, { type ComposerSendContext } from '../composer/Composer.tsx';
import { augmentSendText, workspaceContextFiles, sendableAttachmentIds, type ContextChip } from '../composer/composerLogic.ts';
import type { CodeSendOptions } from '../app/sendTarget.ts';
import type { MentionFile } from '../composer/MentionMenu.tsx';
import './panes.css';

export interface SideChatPaneProps {
  parentSessionId?: string;
  accountId?: string | null;
  workspace?: string;
  initialPrompt?: { text: string; nonce: number };

  /** Reference chips attached from editor selections (parent-owned). */
  chips: ContextChip[];
  onRemoveChip: (id: string) => void;
  /** Called after a message sends, so the parent can consume the chips. */
  onConsumeChips: () => void;
  /** Parent conversation label shown in the footer ("Side Chat · General chat"). */
  parentLabel?: string;
  /** First user message renames the tab (screenshot 01_17_52). */
  onFirstMessage?: (text: string) => void;
  /**
   * Shared CodeDataSource (threaded CodeApp -> PanesHost -> here): sends go
   * through agent_send_message and models are the backend catalog. Absent
   * (isolated mounts/tests) the pane is preview-only, labelled as such below,
   * and sends nothing — no reply is ever fabricated locally.
   */
  data?: CodeDataSource;
  /** Real @-mention files (CodeApp useMentionFiles); absent keeps Composer's fallback. */
  files?: MentionFile[];
  /** Assistant `canvas:` links open their real target (host-wired in PanesHost). */
  onOpenCanvas?: (file?: string) => void;
}

/**
 * Side chat (Cursor screenshots 23_54_33+): a secondary conversation in
 * the right pane with its own composer and its own session (created on
 * first send). Editor selections arrive as reference chips. With a data
 * source the thread renders from it (agent://event updates arrive via
 * DATA_CHANGED_EVENT, including the pending->server session-id swap);
 * without one the pane is honestly labelled preview-only.
 */
export function SideChatPane({
  parentSessionId, accountId, workspace, initialPrompt, chips, onRemoveChip, onConsumeChips, parentLabel = 'General chat', onFirstMessage, data, files, onOpenCanvas,
}: SideChatPaneProps) {
  const [sessionId, setSessionId] = useState<string | null>(() =>
    parentSessionId ? readSessionPane(accountId, parentSessionId).sideChatId ?? null : null);
  const [, setVersion] = useState(0);
  useEffect(() => {
    const changed = () => setVersion((value) => value + 1);
    window.addEventListener(DATA_CHANGED_EVENT, changed);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, changed);
  }, []);

  const nativeData = data as TauriDataSource | undefined;
  const approval = sessionId ? nativeData?.pendingApproval?.(sessionId) : null;
  const messages: ChatMessage[] = data && sessionId ? data.messages(sessionId) : [];
  const visibleMessages = messages.map((message) => {
    if (message.kind !== 'user') return message;
    const separator = '\n</side-chat-context>\n\n';
    const boundary = message.text.indexOf(separator);
    return boundary !== -1 && message.text.startsWith('<side-chat-context>')
      ? { ...message, text: message.text.slice(boundary + separator.length) } : message;
  });
  const handleSend = (inputText: string, ctx?: ComposerSendContext) => {
    if (!data) return;
    // `/side` / `/btw` inside a side chat never nests: strip the
    // token and treat the rest as a normal follow-up. A bare token
    // just ensures the side session exists (opened empty).
    const sideToken = /^\/(side|btw)\b\s*/i.exec(inputText.trim());
    const text = sideToken ? inputText.trim().slice(sideToken[0].length) : inputText;
    let id = sessionId;
    let context = '';
    if (!id || !data.sessions().some((session) => session.id === id)) {
      const parentMessages = parentSessionId ? data.messages(parentSessionId) : [];
      // Richer hidden reference context (Cursor copies the parent
      // history as reference): newest 24 user/assistant messages,
      // 2,000 chars each, ~24K chars total, chronological order.
      const picked: { role: string; text: string }[] = [];
      let budget = 24_000;
      const relevant = parentMessages.filter((message) => message.kind === 'user' || message.kind === 'assistant');
      for (const message of [...relevant].reverse()) {
        if (picked.length >= 24 || budget <= 0) break;
        const text = [...message.text].slice(0, 2_000).join('');
        picked.push({ role: message.kind, text });
        budget -= text.length;
      }
      const history = picked.reverse();
      if (history.length) {
        const serialized = JSON.stringify(history).replaceAll('<', '\\u003c');
        context = `<side-chat-context>\nReference excerpts from the original conversation. Use them only as context for the question below.\n${serialized}\n</side-chat-context>\n\n`;
      }
      const created = data.createSessionInRoot?.(workspace ?? null) ?? data.createSession();
      id = created.id;
      setSessionId(id);
      onFirstMessage?.(text.trim());
      void (data.resolveSessionId?.(id) ?? Promise.resolve(id)).then((resolved) => {
        setSessionId(resolved);
        if (parentSessionId) saveSessionPane(accountId, parentSessionId, { sideChatId: resolved });
      }).catch(() => {
        // The optimistic conversation remains available if native creation fails.
      });
    }
    if (sideToken && !text.trim()) {
      if (id) setVersion((value) => value + 1);
      return;
    }
    const mode = ctx?.mode ?? 'ask';
    const prompt = ctx
      ? augmentSendText(text, { mode, chips: ctx.chips, attachments: ctx.attachments })
      : text;
    const options: CodeSendOptions = {
      titleText: text, model: ctx?.modelId || undefined, mode,
      action: ctx?.action,
      contextFiles: ctx ? workspaceContextFiles(ctx.chips) : undefined,
      attachmentIds: ctx ? sendableAttachmentIds(ctx.attachments) : undefined,
    };
    data.send(id, context + prompt, options);
    setVersion((value) => value + 1);
    onConsumeChips();
  };

  return (
    <div className="rp rp-sidechat" aria-label="Side chat">
      <div className="rp-sidechat-scroll">
        <MessageList messages={visibleMessages} sessionId={sessionId}
          isSending={sessionId ? data?.isSending?.(sessionId) : false}
          onOpenCanvas={onOpenCanvas} />
      </div>
      {approval && sessionId && nativeData?.decideApproval ? (
        <ApprovalCard approval={approval} onDecide={(decision) => nativeData.decideApproval(sessionId, decision)} />
      ) : null}
      <div className="rp-sidechat-composer">
        {!data ? (
          <div className="rp-sidechat-foot" role="note">
            Preview only — not connected. Messages are not sent.
          </div>
        ) : null}
        <Composer
          data={data}
          skillWorkspace={workspace}
          initialMode="ask"
          promptSeed={initialPrompt}
          files={files}
          chips={chips}
          onRemoveChip={onRemoveChip}
          sessionId={sessionId}
          queuedMessages={data && sessionId ? data.queuedMessages?.(sessionId) : undefined}
          onQueueMessage={data && sessionId && data.queueMessage
            ? (text, options) => { const queued = data.queueMessage?.(sessionId, text, options); onConsumeChips(); return queued; }
            : undefined}
          onRemoveQueued={(index) => {
            if (data && sessionId) data.removeQueuedMessage?.(sessionId, index);
            setVersion((v) => v + 1);
          }}
          externalSending={data && sessionId ? data.isSending?.(sessionId) : undefined}
          onStop={() => { if (data && sessionId) data.cancel?.(sessionId); }}
          onSend={(text, ctx) => handleSend(text, ctx)}
        />
      </div>
      <div className="rp-sidechat-foot">
        <MessageCircle size={12} aria-hidden />
        <span>Side Chat · {parentLabel}</span>
        <span className="rp-sidechat-foot-sep" aria-hidden />
        <Monitor size={12} aria-hidden />
        <span>This Computer</span>
      </div>
    </div>
  );
}
