import { filePresentation } from './filePresentation';
import { useState } from 'react';
import { Star, Trash2 } from 'lucide-react';
import DownloadLink from '../../shared/ui/DownloadLink';
import { libraryAPI } from '../../shared/graphql/library';
import { workspace } from '../../shared/graphql/workspace';
import { libraryChanged } from './events';
import { fileSize } from '../../shared/lib/fileSize';
import type { LibraryFile } from './types';
export default function FileProperties({
  file,
  userId,
  busy,
  onUpdated,
  onDeleted,
  onWorking,
  onDirty,
  onReload,
  onAttach,
}: {
  file: LibraryFile;
  userId: string;
  busy: boolean;
  onUpdated: (v: LibraryFile) => void;
  onDeleted: () => void;
  onWorking: (v: boolean) => void;
  onDirty: (v: boolean) => void;
  onReload: () => void;
  onAttach?: () => void;
}) {
  const [name, setName] = useState(file.name);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  async function change(starred?: boolean) {
    if (working || busy) return;
    setWorking(true);
    onWorking(true);
    setError('');
    try {
      const value = await libraryAPI.update({
        id: file.id,
        revision: file.revision,
        ...(starred === undefined ? { name } : { starred }),
      });
      onUpdated(value);
      if (starred === undefined) onDirty(false);
      libraryChanged(userId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
      onWorking(false);
    }
  }
  return (
    <section className="library-properties" aria-label="File properties">
      <dl>
        <div>
          <dt>Size</dt>
          <dd>{fileSize(file.size)}</dd>
        </div>
        <div>
          <dt>Source</dt>
          <dd>{file.origin === 'generated' ? 'Generated in a response' : 'Uploaded'}</dd>
        </div>
        <div>
          <dt>Added</dt>
          <dd>{new Date(file.createdAt).toLocaleString()}</dd>
        </div>
        <div>
          <dt>Type</dt>
          <dd>{filePresentation(file).label}</dd>
        </div>
      </dl>
      <div className="library-detail-actions">
        <DownloadLink
          className="primary-button"
          href={`/api/uploads/${file.id}`}
          download={file.name}
        >
          Download
        </DownloadLink>
        <button
          className="secondary-button"
          aria-pressed={file.starred}
          disabled={busy || working || name !== file.name}
          onClick={() => void change(!file.starred)}
        >
          <Star size={16} fill={file.starred ? 'currentColor' : 'none'} />
          {file.starred ? 'Favorited' : 'Favorite'}
        </button>
        {onAttach && (
          <button className="secondary-button" disabled={busy || working} onClick={onAttach}>
            Use in chat
          </button>
        )}
      </div>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void change();
        }}
      >
        <label>
          File name
          <input
            required
            maxLength={180}
            value={name}
            disabled={busy || working}
            onChange={(e) => {
              setName(e.target.value);
              onDirty(e.target.value !== file.name);
            }}
          />
        </label>
        <p className="field-help">
          Renaming changes the library and download name. The file format stays the same.
        </p>
        <button
          className="secondary-button"
          disabled={busy || working || !name.trim() || name === file.name}
        >
          {working ? 'Saving…' : 'Rename file'}
        </button>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}{' '}
          <button onClick={onReload} disabled={working}>
            Reload file
          </button>
        </p>
      )}
      <section className="library-delete">
        <h3>Delete file</h3>
        {file.references || file.projects ? (
          <p className="field-help">
            Retained by {file.references} message/version references and {file.projects} projects.
            Remove those references before deleting this upload.
          </p>
        ) : (
          <>
            <p className="field-help">
              This permanently removes the unused upload from your account.
            </p>
            {confirm ? (
              <div className="library-detail-actions">
                <button
                  className="danger-button"
                  disabled={busy || working || name !== file.name}
                  onClick={() => {
                    if (working) return;
                    setWorking(true);
                    onWorking(true);
                    setError('');
                    void workspace
                      .deleteFile(file.id)
                      .then(() => {
                        libraryChanged(userId);
                        onDeleted();
                      })
                      .catch((e) => setError(e.message))
                      .finally(() => {
                        setWorking(false);
                        onWorking(false);
                      });
                  }}
                >
                  Delete “{file.name}”
                </button>
                <button disabled={working} onClick={() => setConfirm(false)}>
                  Keep file
                </button>
              </div>
            ) : (
              <button
                className="secondary-button"
                disabled={busy || working}
                onClick={() => setConfirm(true)}
              >
                <Trash2 size={15} />
                Delete file…
              </button>
            )}
          </>
        )}
      </section>
    </section>
  );
}
