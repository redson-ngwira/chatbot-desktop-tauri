import * as Menu from '@radix-ui/react-dropdown-menu';
import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  LoaderCircle,
  MoreHorizontal,
  RotateCcw,
  X,
} from 'lucide-react';
import type { Attachment } from '../../../shared/types';
import AttachmentPreview from '../../files/AttachmentPreview';
import AttachmentTile, { canPreviewAttachment } from '../../files/AttachmentTile';
import type { AttachmentPreview as AttachmentPreviewState, UploadTask } from './useAttachments';

export default function AttachmentTray({
  files,
  tasks,
  previews,
  busy,
  onRemove,
  onMove,
  onDismiss,
  onRetry,
}: {
  files: Attachment[];
  tasks: UploadTask[];
  previews: Record<string, AttachmentPreviewState>;
  busy: boolean;
  onRemove: (index: number) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onDismiss: (id: string) => void;
  onRetry: (id: string) => void;
}) {
  const [selected, setSelected] = useState<{ file: Attachment; local?: File }>();
  if (!files.length && !tasks.length) return null;
  return (
    <div className="composer-attachments">
      <div className="attachment-tray" role="group" aria-label="Message attachments" tabIndex={0}>
        {[
          ...files.map((file, index) => {
            const preview = file.id ? previews[file.id] : undefined;
            return (
              <AttachmentTile
                key={preview?.key ?? file.id ?? `${file.name}:${index}`}
                file={file}
                local={preview?.file}
                onOpen={
                  canPreviewAttachment(file) && (file.id || preview)
                    ? () => setSelected({ file, local: preview?.file })
                    : undefined
                }
                actions={
                  <>
                    {files.length > 1 && (
                      <Menu.Root>
                        <Menu.Trigger
                          type="button"
                          aria-label={`Reorder ${file.name}`}
                          disabled={busy}
                        >
                          <MoreHorizontal size={14} />
                        </Menu.Trigger>
                        <Menu.Portal>
                          <Menu.Content
                            className="workspace-menu"
                            sideOffset={5}
                            collisionPadding={12}
                          >
                            <Menu.Item
                              className="workspace-menu-item"
                              disabled={index === 0}
                              onSelect={() => onMove(index, -1)}
                            >
                              <ArrowLeft size={15} /> Move earlier
                            </Menu.Item>
                            <Menu.Item
                              className="workspace-menu-item"
                              disabled={index === files.length - 1}
                              onSelect={() => onMove(index, 1)}
                            >
                              <ArrowRight size={15} /> Move later
                            </Menu.Item>
                          </Menu.Content>
                        </Menu.Portal>
                      </Menu.Root>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      disabled={busy}
                      onClick={() => onRemove(index)}
                    >
                      <X size={14} />
                    </button>
                  </>
                }
              />
            );
          }),
          ...tasks.map((task) => {
            const failed = task.status === 'failed';
            const cancelled = task.status === 'cancelled';
            const active = !failed && !cancelled;
            const file = { name: task.file.name, mime: task.file.type };
            const status = cancelled
              ? 'Upload canceled'
              : failed
                ? 'Upload failed'
                : task.status === 'transcribing'
                  ? 'Transcribing'
                  : task.status === 'queued'
                    ? 'Waiting to upload'
                    : 'Uploading';
            return (
              <AttachmentTile
                key={task.id}
                file={file}
                local={task.file}
                onOpen={
                  canPreviewAttachment(file)
                    ? () => setSelected({ file, local: task.file })
                    : undefined
                }
                status={
                  <span
                    className={`attachment-tile-status ${failed ? 'attachment-failed' : ''}`}
                    role="status"
                    title={status}
                  >
                    {active ? (
                      <LoaderCircle size={14} className="spin" aria-hidden="true" />
                    ) : (
                      <AlertCircle size={14} aria-hidden="true" />
                    )}
                    <span className="sr-only">
                      {status} {task.file.name}
                    </span>
                  </span>
                }
                actions={
                  <>
                    {!active && (
                      <button
                        type="button"
                        aria-label={`Retry ${task.file.name}`}
                        disabled={busy || task.inFlight}
                        onClick={() => onRetry(task.id)}
                      >
                        <RotateCcw size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`${active ? 'Cancel upload of' : 'Remove'} ${task.file.name}`}
                      onClick={() => onDismiss(task.id)}
                    >
                      <X size={14} />
                    </button>
                  </>
                }
              />
            );
          }),
        ]}
      </div>
      {selected && (
        <AttachmentPreview
          file={selected.file}
          local={selected.local}
          onClose={() => setSelected(undefined)}
        />
      )}
      {tasks.some((task) => task.status === 'failed') && (
        <ul className="attachment-errors" aria-live="polite">
          {tasks
            .filter((task) => task.status === 'failed')
            .map((task) => (
              <li key={task.id}>
                <strong>{task.file.name}</strong> <span>{task.error || 'Upload failed.'}</span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
