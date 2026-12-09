import { FileCode2, Paperclip, X } from 'lucide-react';
import {
  contextChipLabel, type AttachmentChip, type ContextChip, type QueuedMessage,
} from './composerLogic.ts';

/** Editor-selection reference chips inside the composer card. */
export function ContextChips({
  chips, onRemove,
}: {
  chips: ContextChip[];
  onRemove?: (id: string) => void;
}) {
  return (
    <div className="cm-chips" aria-label="Attached context">
      {chips.map((chip) => {
        const label = contextChipLabel(chip);
        return (
          <span key={chip.id} className="cm-chip">
            <FileCode2 size={13} className="cm-chip-icon" aria-hidden />
            <span className="cm-chip-file">{chip.file}</span>
            <span className="cm-chip-lines">
              {chip.startLine === chip.endLine
                ? `L${chip.startLine}`
                : `L${chip.startLine}-${chip.endLine}`}
            </span>
            {onRemove ? (
              <button
                type="button"
                className="cm-chip-remove"
                aria-label={`Remove ${label}`}
                onClick={() => onRemove(chip.id)}
              >
                <X size={12} aria-hidden />
              </button>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

/**
 * Queued follow-ups above the composer (Cursor parity), with remove
 * buttons, plus the inline queue-fault note. Removal dequeues
 * host-side in desktop mode (`agent_dequeue_queued`); outside Tauri
 * the list is local-only and labelled preview.
 */
export function QueuedChips({
  items, preview, note, onRemove,
}: {
  items: QueuedMessage[];
  preview: boolean;
  note: string | null;
  onRemove: (id: string) => void;
}) {
  if (items.length === 0 && !note) return null;
  return (
    <>
      {items.length > 0 ? (
        <div className="cm-queued" aria-label={preview ? 'Queued messages (preview)' : 'Queued messages'}>
          {preview ? <span className="cm-queued-label">Queued (preview)</span> : null}
          {items.map((item) => (
            <span key={item.id} className="cm-queue-chip">
              <span className="cm-queue-text">{item.text}</span>
              <button
                type="button"
                className="cm-chip-remove"
                aria-label="Remove queued message"
                title="Remove queued message"
                onClick={() => onRemove(item.id)}
              >
                <X size={12} aria-hidden />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {note ? <div className="cm-queue-note" role="note">{note}</div> : null}
    </>
  );
}

/** Uploaded-file chips: name while uploading, failed state on error. */
export function AttachmentChips({
  attachments, onRemove,
}: {
  attachments: AttachmentChip[];
  onRemove: (id: string) => void;
}) {
  return (
    <div className="cm-chips" aria-label="Attached files">
      {attachments.map((chip) => (
        <span key={chip.id} className="cm-chip" data-status={chip.status}>
          <Paperclip size={13} className="cm-chip-icon" aria-hidden />
          <span className="cm-chip-file">{chip.name}</span>
          {chip.status === 'uploading' ? <span className="cm-chip-lines">uploading…</span> : null}
          {chip.status === 'error' ? (
            <span className="cm-chip-lines cm-chip-error" title={chip.error}>failed</span>
          ) : null}
          <button
            type="button"
            className="cm-chip-remove"
            aria-label={`Remove ${chip.name}`}
            onClick={() => onRemove(chip.id)}
          >
            <X size={12} aria-hidden />
          </button>
        </span>
      ))}
    </div>
  );
}
