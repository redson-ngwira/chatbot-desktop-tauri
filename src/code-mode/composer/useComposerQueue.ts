// Follow-up queue controls for the composer (Cursor parity): Enter
// while a turn runs queues instead of sending a new turn. The host
// drains queued texts after each turn, so this hook never resends
// them — it queues, displays, removes (display-side), and refreshes.
//
// Modes by wiring:
// - Controlled (parent passes onQueueMessage + queuedMessages wired
//   to CodeDataSource.queueMessage — CodeApp, SplitPane): display and
//   queueing delegate to the data source (Tauri host-backed, or the
//   mock's local list outside Tauri, labelled preview below).
// - Uncontrolled host (Tauri + sessionId, no parent wiring — e.g.
//   SideChatPane, which does not pass a session yet): direct port
//   calls with optimistic display, refreshed on mount, after a queued
//   send, when sending flips false, and on data-changed while idle
//   (the notify that follows a turn-done / send settle).
// - Uncontrolled preview (outside Tauri or no session): local-only.
//
// Failures surface as a small note formatted via bridge/faults — raw
// host prose never becomes user text, and a failed optimistic chip
// rolls back. Refresh failures keep the current list silently (the
// next settle/turn-done retries) so streaming never spams the note.
import { useEffect, useRef, useState } from 'react';
import type { CodeDataSource, SendOptions } from '../app/data.ts';
import { DATA_CHANGED_EVENT } from '../app/agentWire.ts';
import { fromCommandError } from '../bridge/faults.ts';
import { agentQueueMessage, agentQueuedMessages } from '../bridge/ports/queue.ts';
import {
  MAX_QUEUED_MESSAGES, hostQueuedMessages, withQueuedMessage, withoutQueuedMessage,
  type QueuedMessage,
} from './composerLogic.ts';

export interface ComposerQueueControls {
  /** Display items (controlled ids are per-index `host-<n>`). */
  items: QueuedMessage[];
  /** True when the list is local-only (outside Tauri preview). */
  preview: boolean;
  /** Inline fault note (formatted fault text only), or null. */
  note: string | null;
  /** Queue one (already context-augmented) text. False = refused locally (blank/full) so the composer keeps the input text. */
  enqueue(text: string, options?: Pick<SendOptions, 'mode' | 'model'>): boolean;
  /** Remove one display item (host queue itself has no dequeue command). */
  remove(id: string): void;
}

export function useComposerQueue(opts: {
  data?: CodeDataSource;
  sessionId?: string | null;
  inTauri: boolean;
  isSending?: boolean;
  /** Parent-owned display texts (controlled mode). */
  queuedMessages?: string[];
  /** Parent queue delegate returning the host queue length (controlled mode). */
  onQueueMessage?: (text: string, options?: Pick<SendOptions, 'mode' | 'model'>) => Promise<unknown> | void;
  /** Parent display-removal delegate (controlled mode). */
  onRemoveQueued?: (index: number) => void;
}): ComposerQueueControls {
  const controlled = opts.onQueueMessage !== undefined;
  const hostBacked = controlled ? opts.inTauri : (opts.inTauri && Boolean(opts.sessionId));
  const [internal, setInternal] = useState<QueuedMessage[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const counter = useRef(0);
  const sessionRef = useRef<string | null>(opts.sessionId ?? null);
  const refreshInFlight = useRef(false);
  const sendingRef = useRef(Boolean(opts.isSending));
  const items = controlled ? hostQueuedMessages(opts.queuedMessages ?? []) : internal;

  const refreshHost = (sessionId: string): void => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    void agentQueuedMessages({ sessionId })
      .then((texts) => {
        if (sessionRef.current === sessionId) {
          setInternal(hostQueuedMessages(Array.isArray(texts) ? texts : []));
        }
      })
      .catch(() => { /* Keep the current list; the next refresh retries. */ })
      .finally(() => { refreshInFlight.current = false; });
  };

  // New session: reset display, then peek the host list (uncontrolled host mode).
  useEffect(() => {
    sessionRef.current = opts.sessionId ?? null;
    setInternal([]);
    setNote(null);
    if (!controlled && opts.inTauri && opts.sessionId) refreshHost(opts.sessionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- session switch only; controlled/inTauri are mount-stable wiring
  }, [opts.sessionId]);

  // Turn settled (sending true -> false): the host may have drained the queue.
  useEffect(() => {
    const was = sendingRef.current;
    sendingRef.current = Boolean(opts.isSending);
    if (was && !opts.isSending && !controlled && opts.inTauri && opts.sessionId) {
      refreshHost(opts.sessionId);
    }
  }, [opts.isSending]); // eslint-disable-line react-hooks/exhaustive-deps

  // Data-changed while idle (the notify after turn-done/settle): refresh.
  useEffect(() => {
    if (controlled || !opts.inTauri || !opts.sessionId || typeof window === 'undefined') return;
    const sessionId = opts.sessionId;
    const onChanged = (): void => { if (!sendingRef.current) refreshHost(sessionId); };
    window.addEventListener(DATA_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, onChanged);
  }, [controlled, opts.inTauri, opts.sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  const enqueue = (raw: string, options?: Pick<SendOptions, 'mode' | 'model'>): boolean => {
    const value = raw.trim();
    if (value === '') return false;
    if (items.length >= MAX_QUEUED_MESSAGES) {
      setNote(`Queue is full (${MAX_QUEUED_MESSAGES} messages max).`);
      return false;
    }
    if (controlled) {
      // Parent/data source owns the display (optimistic there); failures land here as a note.
      void Promise.resolve(opts.onQueueMessage?.(value, options))
        .then(() => setNote(null))
        .catch((err: unknown) => setNote(`Queue failed: ${fromCommandError(err).message}`));
      return true;
    }
    const item: QueuedMessage = { id: `q-${counter.current += 1}`, text: value };
    setInternal((list) => withQueuedMessage(list, item));
    if (opts.inTauri && opts.sessionId) {
      const sessionId = opts.sessionId;
      void agentQueueMessage({ sessionId, text: value, ...options })
        .then(() => { setNote(null); refreshHost(sessionId); })
        .catch((err: unknown) => {
          setInternal((list) => withoutQueuedMessage(list, item.id));
          setNote(`Queue failed: ${fromCommandError(err).message}`);
        });
    }
    return true;
  };

  const remove = (id: string): void => {
    if (controlled) {
      const index = items.findIndex((m) => m.id === id);
      if (index >= 0) opts.onRemoveQueued?.(index);
      return;
    }
    setInternal((list) => withoutQueuedMessage(list, id));
  };

  return { items, preview: !hostBacked, note, enqueue, remove };
}
