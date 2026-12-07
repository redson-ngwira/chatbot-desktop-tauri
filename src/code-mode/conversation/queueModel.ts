// Ordered multi-item queue presentation model (C-13; producer
// shape session S2-15: `queuedPrompts[] {id, text, deliveryPhase}`
// in the task record, legacy single `queuedPrompt` migrated on load
// as a one-item list). Conversation consumes that exact shape — it
// invents no second persisted queue field. The UI delivery bucket
// (`queued` / `steering` / `rejected-to-end-of-turn`, C-44) is
// derived presentation of `deliveryPhase` (`currentTurn`|`nextTurn`)
// plus the steer/queue gesture and boundary state (SubmitPlanner
// derivePendingView), never a second persisted enum. All ops here
// are presentation-only transforms: the host/session seam persists
// the returned list; nothing here owns storage or run semantics.

import {
  derivePendingView, type PendingView,
} from './SubmitPlanner.ts';
import type {
  DeliveryPhase, QueuedPromptItem as SessionQueuedPromptItem,
} from '../session/record/schema.ts';

export type QueueDeliveryPhase = DeliveryPhase;

/**
 * S2-15 producer item shape (landed in session/record/schema.ts:
 * stable id, required deliveryPhase). Re-exported so conversation
 * consumers code against the exact producer type, never a copy.
 */
export type QueuedPromptItem = SessionQueuedPromptItem;

/** Legacy landed single-slot shape (pre-S2-15 `queuedPrompt`). */
export interface LegacyQueuedPrompt {
  text: string;
  deliveryPhase?: QueueDeliveryPhase | string;
}

function phaseOf(raw: unknown): QueueDeliveryPhase {
  return raw === 'nextTurn' ? 'nextTurn' : 'currentTurn';
}

/**
 * Normalise whatever the producer seam currently exposes into the
 * ordered list. A present `queuedPrompts` array (even empty) is the
 * S2-15 list and wins; otherwise a legacy single `queuedPrompt`
 * (object or pre-deliveryPhase string) loads as a one-item list with
 * a deterministic id (position-derived only, never random — a
 * recovered queue renders in its original order). Empty texts drop.
 */
export function queueItemsFromProducer(input: {
  queuedPrompts?: readonly QueuedPromptItem[] | null;
  queuedPrompt?: LegacyQueuedPrompt | string | null;
}): QueuedPromptItem[] {
  if (Array.isArray(input.queuedPrompts)) {
    const out: QueuedPromptItem[] = [];
    input.queuedPrompts.forEach((item, i) => {
      if (item === null || typeof item !== 'object' ||
          typeof item.text !== 'string' || item.text === '') return;
      out.push({
        id: typeof item.id === 'string' && item.id !== '' ? item.id : `queued-${i}`,
        text: item.text,
        deliveryPhase: phaseOf(item.deliveryPhase),
      });
    });
    return out;
  }
  const legacy = input.queuedPrompt;
  if (typeof legacy === 'string') {
    return legacy === '' ? [] : [{ id: 'legacy-0', text: legacy, deliveryPhase: 'currentTurn' }];
  }
  if (legacy !== null && legacy !== undefined &&
      typeof legacy === 'object' && typeof legacy.text === 'string' && legacy.text !== '') {
    return [{ id: 'legacy-0', text: legacy.text, deliveryPhase: phaseOf(legacy.deliveryPhase) }];
  }
  return [];
}

/** Per-item tray presentation (C-13/C-44 derived bucket + label). */
export interface QueueItemView extends PendingView {
  item: QueuedPromptItem;
  /** currentTurn items steer at the next boundary; nextTurn items queue to turn end. */
  gesture: 'steer' | 'queue';
}

export function queueItemView(
  item: QueuedPromptItem,
  opts: { busy: boolean; steerWindowOpen?: boolean },
): QueueItemView {
  const gesture = item.deliveryPhase === 'nextTurn' ? 'queue' : 'steer';
  return {
    ...derivePendingView({
      text: item.text, deliveryPhase: item.deliveryPhase,
      busy: opts.busy, gesture,
      ...(opts.steerWindowOpen !== undefined
        ? { steerWindowOpen: opts.steerWindowOpen } : {}),
    }),
    item, gesture,
  };
}

/** Append a busy-submit (C-13: second busy-submit appends by default). */
export function appendQueuedItem(
  items: readonly QueuedPromptItem[], item: QueuedPromptItem,
): QueuedPromptItem[] {
  if (item.text === '' || items.some((x) => x.id === item.id)) return [...items];
  return [...items, { ...item, deliveryPhase: phaseOf(item.deliveryPhase) }];
}

export function removeQueuedItem(
  items: readonly QueuedPromptItem[], id: string,
): QueuedPromptItem[] {
  return items.some((x) => x.id === id) ? items.filter((x) => x.id !== id) : [...items];
}

/** Set one item's delivery class (per-item Steer / Queue gesture). */
export function withDeliveryPhase(
  items: readonly QueuedPromptItem[], id: string, phase: QueueDeliveryPhase,
): QueuedPromptItem[] {
  return items.map((x) => (x.id === id ? { ...x, deliveryPhase: phase } : x));
}

/** Keyboard/drag reorder step (clamped; unknown id is a no-op copy). */
export function moveQueuedItem(
  items: readonly QueuedPromptItem[], id: string, dir: -1 | 1,
): QueuedPromptItem[] {
  const from = items.findIndex((x) => x.id === id);
  if (from < 0) return [...items];
  const to = Math.min(items.length - 1, Math.max(0, from + dir));
  if (to === from) return [...items];
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Edit-back: pop one item's text to the draft, leaving the rest queued. */
export function editBackQueuedItem(
  items: readonly QueuedPromptItem[], id: string,
): { items: QueuedPromptItem[]; text: string | null } {
  const item = items.find((x) => x.id === id);
  if (item === undefined) return { items: [...items], text: null };
  return { items: items.filter((x) => x.id !== id), text: item.text };
}
