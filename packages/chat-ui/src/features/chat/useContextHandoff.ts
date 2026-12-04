import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/lib/api';

const maxPromptBytes = 32000;

export function useContextHandoff({
  conversationId,
  draft,
  blocked,
  openDraft,
  notify,
}: {
  conversationId?: string;
  draft: string;
  blocked: boolean;
  openDraft: (draft: string) => void;
  notify: (message: string) => void;
}) {
  const pending = useRef<AbortController | null>(null);
  const latest = useRef({ conversationId, draft, blocked, openDraft });
  latest.current = { conversationId, draft, blocked, openDraft };
  const [loading, setLoading] = useState(false);
  useEffect(() => () => pending.current?.abort(), [conversationId]);

  async function start() {
    if (!conversationId || blocked || pending.current) return;
    const locationAtStart = location.href;
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    try {
      const handoff = await api<{ draft: string }>(
        `/conversations/${encodeURIComponent(conversationId)}/handoff`,
        { signal: controller.signal },
      );
      const current = latest.current;
      if (controller.signal.aborted || current.conversationId !== conversationId ||
          current.blocked || location.href !== locationAtStart) return;
      if (!handoff.draft?.trim()) throw new Error('Could not load a continuation summary.');
      const next = handoff.draft + current.draft;
      if (new TextEncoder().encode(next).length > maxPromptBytes) {
        notify('Your draft was kept. Shorten it to leave room for the continuation summary.');
        return;
      }
      current.openDraft(next);
    } catch (error) {
      if (!controller.signal.aborted) {
        notify(error instanceof Error ? error.message : 'Could not prepare the continuation summary.');
      }
    } finally {
      pending.current = null;
      setLoading(false);
    }
  }

  return { loading, start };
}
