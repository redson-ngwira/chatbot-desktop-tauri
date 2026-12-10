import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Monitor } from 'lucide-react';
import type { ChatMessage, CodeDataSource } from '../app/data.ts';
import { DATA_CHANGED_EVENT } from '../app/agentWire.ts';
import AssistantTurn from '../chat/AssistantTurn.tsx';
import UserBubble from '../chat/UserBubble.tsx';
import Composer, { type ComposerSendContext } from '../composer/Composer.tsx';
import { augmentSendText, workspaceContextFiles, sendableAttachmentIds, type ContextChip } from '../composer/composerLogic.ts';
import type { CodeSendOptions } from '../app/sendTarget.ts';
import type { MentionFile } from '../composer/MentionMenu.tsx';
import './panes.css';

export interface SideChatPaneProps {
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
  chips, onRemoveChip, onConsumeChips, parentLabel = 'General chat', onFirstMessage, data, files, onOpenCanvas,
}: SideChatPaneProps) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [, setVersion] = useState(0);
  const sessionRef = useRef<string | null>(null);
  const pendingIndexRef = useRef<number | null>(null);
  const sentRef = useRef(false);

  useEffect(() => {
    if (!data || typeof window === 'undefined') return;
    const onChanged = (): void => {
      const current = sessionRef.current;
      if (current?.startsWith('pending-')) {
        const list = data.sessions();
        const idx = list.findIndex((s) => s.id === current);
        if (idx >= 0) pendingIndexRef.current = idx;
        else {
          // reconcileSessionId replaces the pending entry in place.
          const adopted = pendingIndexRef.current !== null ? list[pendingIndexRef.current] : undefined;
          if (adopted && !adopted.id.startsWith('pending-')) {
            sessionRef.current = adopted.id;
            setSessionId(adopted.id);
          }
        }
      }
      setVersion((v) => v + 1);
    };
    window.addEventListener(DATA_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, onChanged);
  }, [data]);

  const messages: ChatMessage[] = data && sessionId ? data.messages(sessionId) : [];

  const handleSend = (text: string, ctx?: ComposerSendContext) => {
    if (!data) return; // Preview-only (labelled in UI): never fake-send.
    if (!sentRef.current) { onFirstMessage?.(text.trim()); sentRef.current = true; }
    let id = sessionRef.current;
    if (id === null) {
      const created = data.createSession();
      id = created.id;
      sessionRef.current = id;
      pendingIndexRef.current = data.sessions().findIndex((s) => s.id === id);
      setSessionId(id);
    }
    // File context goes in the prompt. Rust receives the selected mode separately.
    const prompt = ctx
      ? augmentSendText(text, { mode: ctx.mode, chips: ctx.chips, attachments: ctx.attachments })
      : text;
    const options: CodeSendOptions = {
      model: ctx?.modelId || undefined, mode: ctx?.mode,
      action: ctx?.action,
      contextFiles: ctx ? workspaceContextFiles(ctx.chips) : undefined,
      attachmentIds: ctx ? sendableAttachmentIds(ctx.attachments) : undefined,
    };
    data.send(id, prompt, options);
    setVersion((v) => v + 1);
    onConsumeChips();
  };

  return (
    <div className="rp rp-sidechat" aria-label="Side chat">
      <div className="rp-sidechat-scroll">
        <div className="cm-chat">
          <div className="cm-chat-list">
            {messages.map((message, idx) => {
              if (message.kind === 'user') {
                return <UserBubble key={message.id} text={message.text} />;
              }
              if (message.kind === 'assistant') {
                const isLastAssistant =
                  !messages.slice(idx + 1).some((m) => m.kind === 'assistant');
                return (
                  <AssistantTurn
                    key={`${sessionId ?? ''}:${message.id}`}
                    message={message}
                    sessionId={sessionId}
                    variant="sidechat"
                    timeLabel={isLastAssistant ? 'Just now' : undefined}
                    onOpenCanvas={onOpenCanvas}
                  />
                );
              }
              return null;
            })}
          </div>
        </div>
      </div>
      <div className="rp-sidechat-composer">
        {!data ? (
          <div className="rp-sidechat-foot" role="note">
            Preview only — not connected. Messages are not sent.
          </div>
        ) : null}
        <Composer
          data={data}
          files={files}
          chips={chips}
          onRemoveChip={onRemoveChip}
          sessionId={sessionId}
          queuedMessages={data && sessionId ? data.queuedMessages?.(sessionId) : undefined}
          onQueueMessage={data && sessionRef.current && data.queueMessage
            ? (text, options) => { const queued = data.queueMessage?.(sessionRef.current as string, text, options); onConsumeChips(); return queued; }
            : undefined}
          onRemoveQueued={(index) => {
            if (data && sessionRef.current) data.removeQueuedMessage?.(sessionRef.current, index);
            setVersion((v) => v + 1);
          }}
          externalSending={data && sessionId ? data.isSending?.(sessionId) : undefined}
          onStop={() => { if (data && sessionRef.current) data.cancel?.(sessionRef.current); }}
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
