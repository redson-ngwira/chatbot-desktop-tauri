// Follow-up queue wrappers (host contract agent_queue_message /
// agent_queued_messages). While a turn runs, the frontend queues
// follow-up texts here instead of sending them as ordinary messages;
// the host drains them after each turn (queue-then-run). Only the
// `main` webview may invoke (host label gate).
import type { ContextChip } from '../../composer/composerLogic.ts';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/**
 * Queue one follow-up text for a session. Resolves the new queue
 * length; rejects (host prose) on a blank text, a full queue, or an
 * unknown session — callers surface it via `faults.fromCommandError`,
 * never as raw user text.
 */
export function agentQueueMessage(
  args: { sessionId: string; text: string; mode?: string; model?: string; steer?: boolean; contextFiles?: ContextChip[] },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<number> {
  return invoke('agent_queue_message', args);
}

/**
 * Remove one queued text by FIFO index. Resolves the remaining
 * queue; rejects honestly when the index is stale (queue drained
 * concurrently) — callers surface via `faults.fromCommandError`.
 */
export function agentDequeueQueued(
  args: { sessionId: string; index: number },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<string[]> {
  return invoke('agent_dequeue_queued', { sessionId: args.sessionId, index: args.index });
}

/** Peek the session's queued texts in FIFO order (nothing removed). */
export function agentQueuedMessages(
  args: { sessionId: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<string[]> {
  return invoke('agent_queued_messages', { sessionId: args.sessionId });
}
