// Ordered multi-item queue tray (C-13): renders the S2-15
// stable-id list in order with per-item delivery labels derived
// from deliveryPhase + gesture (queueModel.queueItemView), per-item
// Steer/Queue class, edit-back (pops that item to the draft),
// remove, and keyboard reorder (↑/↓ buttons move the item; focus
// stays on the moved item's controls). Persistence is host-owned:
// every op returns the next list through onChange; with no onChange
// the tray is a labelled read-only preview (never a fake queue).

import {
  editBackQueuedItem, moveQueuedItem, queueItemView, removeQueuedItem,
  withDeliveryPhase, type QueuedPromptItem,
} from './queueModel.ts';

export interface QueueTrayProps {
  items: readonly QueuedPromptItem[];
  busy: boolean;
  steerWindowOpen?: boolean;
  /** Persist the next list (session seam owns the record). */
  onChange?(items: QueuedPromptItem[]): void;
  /** Pop one item's text to the draft (ComposeBox restores caret). */
  onEditBack?(item: QueuedPromptItem): void;
}

export function QueueTray(props: QueueTrayProps) {
  if (props.items.length === 0) return null;
  const items = [...props.items];
  const change = (next: QueuedPromptItem[]): void => props.onChange?.(next);
  const writable = props.onChange !== undefined;
  return (
    <div className="cm-conv-queue" aria-label="Queued follow-ups">
      {items.map((item, i) => {
        const view = queueItemView(item, {
          busy: props.busy,
          ...(props.steerWindowOpen !== undefined
            ? { steerWindowOpen: props.steerWindowOpen } : {}),
        });
        const chip = view.bucket === 'steering' ? 'Steering'
          : view.bucket === 'rejected-to-end-of-turn' ? 'End of turn' : 'Queue';
        return (
          <div key={item.id} className="cm-conv-pending" data-pending-bucket={view.bucket}
            data-queue-item={item.id}>
            <span className="cm-conv-pending-chip">{i + 1}. {chip}</span>
            <span className="cm-conv-pending-text">{item.text}</span>
            <span className="cm-conv-pending-label">{view.label}</span>
            <span className="cm-conv-pending-actions">
              <button type="button" className="cm-conv-mini"
                aria-label={`Edit back queued item ${i + 1}`}
                disabled={!writable}
                onClick={() => {
                  const popped = editBackQueuedItem(items, item.id);
                  if (popped.text !== null) change(popped.items);
                  props.onEditBack?.(item);
                }}>
                Edit back
              </button>
              <button type="button" className="cm-conv-mini"
                aria-label={`Remove queued item ${i + 1}`} disabled={!writable}
                onClick={() => change(removeQueuedItem(items, item.id))}>
                Remove
              </button>
              <button type="button" className="cm-conv-mini"
                aria-label={`Move queued item ${i + 1} up`} disabled={!writable || i === 0}
                onClick={() => change(moveQueuedItem(items, item.id, -1))}>
                ↑
              </button>
              <button type="button" className="cm-conv-mini"
                aria-label={`Move queued item ${i + 1} down`}
                disabled={!writable || i === items.length - 1}
                onClick={() => change(moveQueuedItem(items, item.id, 1))}>
                ↓
              </button>
              {view.gesture === 'queue' ? (
                <button type="button" className="cm-conv-mini" disabled={!writable}
                  aria-label={`Steer queued item ${i + 1} at the next step`}
                  onClick={() => change(withDeliveryPhase(items, item.id, 'currentTurn'))}>
                  Steer
                </button>
              ) : (
                <button type="button" className="cm-conv-mini" disabled={!writable}
                  aria-label={`Queue queued item ${i + 1} to end of turn`}
                  onClick={() => change(withDeliveryPhase(items, item.id, 'nextTurn'))}>
                  Queue
                </button>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}
