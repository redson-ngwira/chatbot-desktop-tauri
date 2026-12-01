import { useState } from 'react';
import { createPortal } from 'react-dom';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ArrowRight, Download, Link2, MoreHorizontal, Pencil, Star, Trash2 } from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import DownloadLink from '../../shared/ui/DownloadLink';
import { libraryAPI } from '../../shared/graphql/library';
import { workspace } from '../../shared/graphql/workspace';
import { libraryChanged } from './events';
import { useLibraryFolders } from './useLibraryFolders';
import type { LibraryFile } from './types';
export default function LibraryFileMenu({
  file,
  userId,
  busy,
  onError,
}: {
  file: LibraryFile;
  userId: string;
  busy: boolean;
  onError: (error: string) => void;
}) {
  const [dialog, setDialog] = useState<'rename' | 'move' | 'delete' | 'share' | null>(null),
    [name, setName] = useState(file.name),
    [folder, setFolder] = useState('__choose__'),
    [working, setWorking] = useState(false),
    [error, setError] = useState('');
  // Loaded only when the menu is opened, not once per grid tile.
  const [open, setOpen] = useState(false);
  const close = () => {
    if (!working) {
      setDialog(null);
      setError('');
    }
  };
  const change = async (action: () => Promise<unknown>) => {
    if (working || busy) return;
    setWorking(true);
    setError('');
    try {
      await action();
      libraryChanged(userId);
      setDialog(null);
    } catch (e) {
      libraryChanged(userId);
      if (dialog) setError((e as Error).message);
      else onError((e as Error).message);
    } finally {
      setWorking(false);
    }
  };
  return (
    <>
      <Dropdown.Root open={open} onOpenChange={setOpen}>
        <Dropdown.Trigger
          className="icon-button library-file-menu-trigger"
          aria-label={`Options for ${file.name}`}
          disabled={busy || working}
        >
          <MoreHorizontal size={18} />
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content
            className="library-menu"
            align="end"
            sideOffset={6}
            collisionPadding={12}
            onCloseAutoFocus={(event) => {
              if (dialog) event.preventDefault();
            }}
          >
            <Dropdown.Item onSelect={() => setDialog('share')}>
              <Link2 size={16} />
              Share
            </Dropdown.Item>
            <Dropdown.Item
              onSelect={() => {
                setName(file.name);
                setDialog('rename');
              }}
            >
              <Pencil size={16} />
              Rename
            </Dropdown.Item>
            <Dropdown.Item asChild>
              <DownloadLink href={`/api/uploads/${file.id}`} download={file.name}>
                <Download size={16} />
                Download
              </DownloadLink>
            </Dropdown.Item>
            <Dropdown.Separator />
            <Dropdown.Item
              onSelect={() =>
                void change(() =>
                  libraryAPI.update({
                    id: file.id,
                    revision: file.revision,
                    starred: !file.starred,
                  }),
                )
              }
            >
              <Star size={16} />
              {file.starred ? 'Remove from favorites' : 'Add to favorites'}
            </Dropdown.Item>
            <FolderMenuItem
              onSelect={() => {
                setFolder('__choose__');
                setDialog('move');
              }}
            />
            <Dropdown.Separator />
            <Dropdown.Item className="danger-text" onSelect={() => setDialog('delete')}>
              <Trash2 size={16} />
              Delete
            </Dropdown.Item>
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
      {dialog === 'share' && createPortal(<FileShareDialog file={file} onClose={close} />, document.body)}
      {dialog && dialog !== 'share' &&
        createPortal(
          <Modal
            title={
              dialog === 'rename' ? 'Rename file' : dialog === 'move' ? 'Move file' : 'Delete file?'
            }
            onClose={close}
          >
            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault();
                void change(() =>
                  dialog === 'rename'
                    ? libraryAPI.update({ id: file.id, revision: file.revision, name })
                    : dialog === 'move'
                      ? libraryAPI.moveFile(file.id, folder, file.revision)
                      : workspace.deleteFile(file.id),
                );
              }}
            >
              {dialog === 'rename' ? (
                <label>
                  File name
                  <input
                    data-autofocus
                    required
                    maxLength={180}
                    value={name}
                    disabled={working}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
              ) : dialog === 'move' ? (
                <FolderDestination
                  userId={userId}
                  value={folder}
                  onChange={setFolder}
                  disabled={working}
                />
              ) : (
                <p className="library-dialog-copy">
                  Delete “{file.name}” from your library? Files referenced by saved conversations or
                  projects must be removed from those references first.
                </p>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="library-dialog-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={working}
                  onClick={close}
                >
                  Cancel
                </button>
                <button
                  className={dialog === 'delete' ? 'danger-button' : 'library-new-button'}
                  disabled={
                    busy ||
                    working ||
                    (dialog === 'rename' && !name.trim()) ||
                    (dialog === 'move' && folder === '__choose__')
                  }
                >
                  {working
                    ? 'Saving…'
                    : dialog === 'rename'
                      ? 'Save'
                      : dialog === 'move'
                        ? 'Move'
                        : 'Delete'}
                </button>
              </div>
            </form>
          </Modal>,
          document.body,
        )}
    </>
  );
}
import { hasServerFeature } from '../../shared/lib/client';
import FileShareDialog from './FileShareDialog';
function FolderMenuItem({ onSelect }: { onSelect: () => void }) {
  return hasServerFeature('library-folders') ? (
    <Dropdown.Item onSelect={onSelect}>
      <ArrowRight size={16} />
      Move to folder
    </Dropdown.Item>
  ) : null;
}
export function FolderDestination({
  userId,
  value,
  onChange,
  disabled,
}: {
  userId: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  const state = useLibraryFolders(userId);
  return (
    <>
      <label>
        Destination
        <select
          data-autofocus
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled || state.loading || !!state.error}
        >
          <option value="__choose__" disabled>
            Choose a destination
          </option>
          <option value="">All files (no folder)</option>
          {state.items.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
      {state.error && (
        <p className="form-error" role="alert">
          {state.error}{' '}
          <button type="button" onClick={state.reload}>
            Retry
          </button>
        </p>
      )}
    </>
  );
}
