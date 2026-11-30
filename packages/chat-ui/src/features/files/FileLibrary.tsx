import { useEffect, useState } from 'react';
import { libraryAPI } from '../../shared/graphql/library';
import { fileSize } from '../../shared/lib/fileSize';
import type { LibraryStats } from '../library/types';
export { fileSize } from '../../shared/lib/fileSize';
export default function FileLibrary({ onOpenLibrary }: { onOpenLibrary: () => void }) {
  const [stats, setStats] = useState<LibraryStats>();
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setError('');
    void libraryAPI
      .stats(abort.signal)
      .then((value) => {
        if (!abort.signal.aborted) setStats(value);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, [version]);
  return (
    <section className="settings-section">
      <h3>Your file library</h3>
      <p className="field-help">
        Search uploads and generated files, preview documents, find source chats and manage
        favorites.
      </p>
      {stats && (
        <p className="field-help">
          {stats.count} of {stats.maxFiles} files · {fileSize(stats.bytes)} of{' '}
          {fileSize(stats.maxBytes)}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error} <button onClick={() => setVersion((v) => v + 1)}>Retry</button>
        </p>
      )}
      <button className="primary-button" onClick={onOpenLibrary}>
        Open library
      </button>
    </section>
  );
}
