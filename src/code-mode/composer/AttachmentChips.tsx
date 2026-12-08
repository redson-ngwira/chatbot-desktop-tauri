import { FileCode2, Paperclip, X } from 'lucide-react';
import {
  contextChipLabel, type AttachmentChip, type ContextChip,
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
