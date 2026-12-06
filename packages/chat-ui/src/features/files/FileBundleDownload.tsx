import { useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { downloadBlob, post } from '../../shared/lib/api';
import { clientFetch } from '../../shared/lib/client';

export default function FileBundleDownload({ ids }: { ids: string[] }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="file-bundle-download">
      <button type="button" disabled={pending} onClick={async () => {
        setPending(true);
        setError('');
        try {
          const response = await clientFetch('/api/uploads/bundle', {
            ...post({ ids }),
            headers: { 'Content-Type': 'application/json' },
          });
          if (!response.ok) {
            const body = await response.json().catch(() => ({}));
            throw new Error(typeof body.error === 'string' ? body.error : 'Couldn’t prepare the download.');
          }
          await downloadBlob('redchats-files.zip', await response.blob());
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : 'Couldn’t download the files.');
        } finally {
          setPending(false);
        }
      }}>
        {pending ? <LoaderCircle size={14} className="spin" aria-hidden /> : <Download size={14} aria-hidden />}
        {pending ? 'Preparing download…' : 'Download all'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
