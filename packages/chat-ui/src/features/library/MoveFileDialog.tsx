import { useState } from 'react';
import Modal from '../../shared/ui/Modal';
import { libraryAPI } from '../../shared/graphql/library';
import { libraryChanged } from './events';
import { FolderDestination } from './LibraryFileMenu';
import type { LibraryFile } from './types';

export default function MoveFileDialog({
  file,
  userId,
  onMoved,
  onClose,
}: {
  file: LibraryFile;
  userId: string;
  onMoved?: () => void;
  onClose: () => void;
}) {
  const [folder, setFolder] = useState('__choose__');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  async function move() {
    if (folder === '__choose__' || working) return;
    setWorking(true);
    setError('');
    try {
      await libraryAPI.moveFile(file.id, folder, file.revision);
      libraryChanged(userId);
      onMoved?.();
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not move this file.');
    } finally {
      setWorking(false);
    }
  }

  return (
    <Modal
      title={`Move “${file.name}”`}
      onClose={() => {
        if (!working) onClose();
      }}
    >
      <form
        className="form-stack"
        onSubmit={(event) => {
          event.preventDefault();
          void move();
        }}
      >
        <FolderDestination userId={userId} value={folder} onChange={setFolder} disabled={working} />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="library-dialog-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={working}>
            Cancel
          </button>
          <button className="library-new-button" disabled={working || folder === '__choose__'}>
            Move
          </button>
        </div>
      </form>
    </Modal>
  );
}
