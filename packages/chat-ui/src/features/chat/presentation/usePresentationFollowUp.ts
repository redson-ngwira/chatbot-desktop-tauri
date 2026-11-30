import { useEffect } from 'react';
import { FOLLOW_UP_EVENT, type FollowUpDetail } from './followUp';

export function usePresentationFollowUp({
  conversationId,
  blocked,
  send,
}: {
  conversationId?: string;
  blocked: boolean;
  send: (
    retry: boolean,
    options: { content: string; attachments: []; mode: 'chat' },
  ) => Promise<unknown>;
}) {
  useEffect(() => {
    const receive = (raw: Event) => {
      const event = raw as CustomEvent<FollowUpDetail>;
      const detail = event.detail;
      if (
        blocked ||
        !conversationId ||
        !detail ||
        detail.conversationId !== conversationId ||
        typeof detail.content !== 'string' ||
        !detail.content.trim() ||
        detail.content.length > 10000
      )
        return;
      event.preventDefault(); // Acknowledge only when the active conversation accepts the click.
      void send(false, { content: detail.content, attachments: [], mode: 'chat' });
    };
    window.addEventListener(FOLLOW_UP_EVENT, receive);
    return () => window.removeEventListener(FOLLOW_UP_EVENT, receive);
  }, [conversationId, blocked, send]);
}
