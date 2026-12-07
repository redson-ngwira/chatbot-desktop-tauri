import { useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { downloadBlob, post } from '../../shared/lib/api';
import { clientFetch } from '../../shared/lib/client';
import { createStoreZip, type BundleZipEntry } from './bundleZip';

/**
 * "Download all" for a >1-file deliverable (A-21c).
 *
 * Two modes, both opt-in so existing website usage is unchanged:
 * - `ids` (existing): asks the server bundle endpoint for upload ids.
 * - `files`: bundles caller-supplied entries locally with the
 *   store-only ZIP writer — the mode a host without the server bundle
 *   endpoint (e.g. Code-mode workspace files) mounts.
 */
export default function FileBundleDownload({
  ids,
  files,
  filename = 'redchats-files.zip',
}: {
  ids?: string[];
  files?: readonly BundleZipEntry[];
  filename?: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const local = files !== undefined;
  const count = local ? files.length : (ids?.length ?? 0);
  if (count < 2) return null;
  return (
    <div className="file-bundle-download">
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setError('');
          try {
            if (local) {
              await downloadBlob(filename, await createStoreZip(files));
            } else {
              const response = await clientFetch('/api/uploads/bundle', {
                ...post({ ids }),
                headers: { 'Content-Type': 'application/json' },
              });
              if (!response.ok) {
                const body = await response.json().catch(() => ({}));
                throw new Error(
                  typeof body.error === 'string' ? body.error : 'Couldn’t prepare the download.',
                );
              }
              await downloadBlob(filename, await response.blob());
            }
          } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Couldn’t download the files.');
          } finally {
            setPending(false);
          }
        }}
      >
        {pending ? (
          <LoaderCircle size={14} className="spin" aria-hidden />
        ) : (
          <Download size={14} aria-hidden />
        )}
        {pending ? 'Preparing download…' : 'Download all'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
