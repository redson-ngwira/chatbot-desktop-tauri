import { useEffect, useState } from 'react';
import { Check, Copy, Link2, Trash2 } from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import { fileShareAPI, type FileShare } from './fileShare';
import type { LibraryFile } from './types';

export default function FileShareDialog({
  file,
  onClose,
}: {
  file: LibraryFile;
  onClose: () => void;
}) {
  const [state, setState] = useState<FileShare | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    void fileShareAPI
      .get(file.id)
      .then(setState)
      .catch((failure: unknown) =>
        setError(failure instanceof Error ? failure.message : 'Could not load the share link.'),
      );
  }, [file.id]);

  async function act(action: 'create' | 'revoke') {
    setWorking(true);
    setError('');
    try {
      setState(await fileShareAPI[action](file.id));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not update the share link.');
    } finally {
      setWorking(false);
    }
  }

  async function copy() {
    if (!state?.url) return;
    try {
      await navigator.clipboard.writeText(state.url);
      setCopied(true);
    } catch {
      setError('Select the link below and copy it manually.');
    }
  }

  const url = state?.shared ? state.url : '';

  return (
    <Modal title={`Share “${file.name}”`} onClose={onClose}>
      <div className="form-stack">
        <p className="library-dialog-copy">
          Anyone with the link can view this file. You can revoke access at any time.
        </p>
        {url ? (
          <>
            <label>
              Share link
              <input data-autofocus readOnly value={url} onFocus={(e) => e.target.select()} />
            </label>
            <div className="library-dialog-actions">
              <button type="button" className="secondary-button" onClick={() => void copy()}>
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <button type="button" className="danger-button" onClick={() => void act('revoke')} disabled={working}>
                <Trash2 size={15} /> Revoke link
              </button>
            </div>
          </>
        ) : (
          <div className="library-dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="library-new-button"
              disabled={working || !state}
              onClick={() => void act('create')}
            >
              <Link2 size={15} /> Create link
            </button>
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
