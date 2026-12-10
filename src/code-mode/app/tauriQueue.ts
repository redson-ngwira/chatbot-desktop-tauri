// Host-backed follow-up queue store for the Tauri data source
// (extracted for the size budget, mirroring tauriApproval.ts): the UI
// queues texts via `agent_queue_message` while a turn runs and the
// host drains them after the turn. This store owns only the DISPLAY
// cache (peeked via `agent_queued_messages`); the host queue is
// authoritative — a refresh replaces the cache wholesale, and a
// removal dequeues host-side via `agent_dequeue_queued` (optimistic
// cache edit, host result replaces the cache, failure re-peeks).
// Queue failures reject to the caller (the composer surfaces them
// via bridge/faults as a note); they never enter the thread as prose.
import { agentDequeueQueued, agentQueueMessage, agentQueuedMessages } from '../bridge/ports/queue.ts';
import { MAX_QUEUED_MESSAGES } from '../composer/composerLogic.ts';
import type { SendOptions } from './data.ts';
import type { TauriInvokeFn } from './tauriEnv.ts';

export interface QueueStoreDeps {
  invoke: TauriInvokeFn | undefined;
  /** True once disposed or the session was archived (drop late results). */
  isDropped(sessionId: string): boolean;
  notify(): void;
}

export interface QueueStore {
  /** Queue one text host-side; resolves the host queue length. Optimistic cache append, rolled back on rejection. */
  queueMessage(sessionId: string, text: string, options?: Pick<SendOptions, 'mode' | 'model'>): Promise<number>;
  /** Display-cache copy for a session (possibly empty/stale until refresh). */
  queuedMessages(sessionId: string): string[];
  /** Remove one entry by FIFO index (host dequeue + optimistic cache). False when out of range. */
  removeQueuedMessage(sessionId: string, index: number): boolean;
  /** Replace the cache from the host peek; failures keep the current cache. */
  refresh(sessionId: string): Promise<string[]>;
  /** Drop a session's cache (archive / id reconcile). */
  drop(sessionId: string): void;
  /** Move a session's cache onto its reconciled id (create/fork swap). */
  move(fromId: string, toId: string): void;
}

export function createQueueStore(deps: QueueStoreDeps): QueueStore {
  const cache = new Map<string, string[]>();
  const textsOf = (sessionId: string): string[] => [...(cache.get(sessionId) ?? [])];
  const setTexts = (sessionId: string, texts: string[]): void => {
    cache.set(sessionId, [...texts]);
    deps.notify();
  };
  async function refresh(sessionId: string): Promise<string[]> {
    if (!deps.invoke || deps.isDropped(sessionId)) return textsOf(sessionId);
    try {
      const texts = await agentQueuedMessages({ sessionId }, deps.invoke);
      if (deps.isDropped(sessionId)) return textsOf(sessionId);
      setTexts(sessionId, Array.isArray(texts) ? texts.filter((t) => typeof t === 'string') : []);
    } catch { /* Keep the current cache; the next turn-done/settle retries. */ }
    return textsOf(sessionId);
  }
  return {
    queuedMessages(sessionId: string): string[] {
      return textsOf(sessionId);
    },
    removeQueuedMessage(sessionId: string, index: number): boolean {
      const list = cache.get(sessionId) ?? [];
      if (index < 0 || index >= list.length) return false;
      setTexts(sessionId, list.filter((_, i) => i !== index));
      if (deps.invoke && !deps.isDropped(sessionId)) {
        void agentDequeueQueued({ sessionId, index }, deps.invoke)
          .then((remaining) => {
            if (!deps.isDropped(sessionId) && Array.isArray(remaining)) {
              setTexts(sessionId, remaining.filter((t) => typeof t === 'string'));
            }
          })
          .catch(() => { void refresh(sessionId); });
      }
      return true;
    },
    async queueMessage(sessionId: string, text: string, options?: Pick<SendOptions, 'mode' | 'model'>): Promise<number> {
      const value = text.trim();
      if (value === '') throw new Error('queued message text must not be empty');
      if (!deps.invoke) throw new Error('Queue is only available in the desktop app');
      // Optimistic display append (under the cap; at the cap the host
      // is still asked, since its drained list may have room).
      const before = cache.get(sessionId) ?? [];
      const optimisticIndex = before.length < MAX_QUEUED_MESSAGES ? before.length : -1;
      if (optimisticIndex >= 0) setTexts(sessionId, [...before, value]);
      try {
        const length = await agentQueueMessage({ sessionId, text: value, ...options }, deps.invoke);
        if (optimisticIndex >= 0 && !deps.isDropped(sessionId)) void refresh(sessionId);
        return length;
      } catch (error) {
        if (optimisticIndex >= 0 && !deps.isDropped(sessionId)) {
          const current = cache.get(sessionId) ?? [];
          // Roll back exactly the optimistic entry (list may have shifted).
          const at = current[optimisticIndex] === value ? optimisticIndex : current.lastIndexOf(value);
          if (at >= 0) setTexts(sessionId, current.filter((_, i) => i !== at));
        }
        throw error;
      }
    },
    refresh,
    drop(sessionId: string): void {
      cache.delete(sessionId);
    },
    move(fromId: string, toId: string): void {
      const pending = cache.get(fromId);
      if (!pending) return;
      cache.delete(fromId);
      cache.set(toId, [...(cache.get(toId) ?? []), ...pending]);
    },
  };
}
