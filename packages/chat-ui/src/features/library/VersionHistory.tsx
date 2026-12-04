import { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, Upload } from 'lucide-react';
import { clientFetch } from '../../shared/lib/client';
import { libraryChanged } from './events';
import type { LibraryFile } from './types';

type Version = {
  id: string;
  name: string;
  size: number;
  createdAt: number;
  current: boolean;
};

function time(timestamp: number) {
  return timestamp ? new Date(timestamp).toLocaleString() : '';
}

export default function VersionHistory({
  file,
  userId,
  onChanged,
}: {
  file: LibraryFile;
  userId: string;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<Version[]>([]);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function load() {
    try {
      const response = await clientFetch(`/api/uploads/${encodeURIComponent(file.id)}/versions`);
      if (!response.ok) throw new Error('Version history is unavailable.');
      const body = (await response.json()) as { versions: Version[] };
      setItems(body.versions ?? []);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not load versions.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id]);

  async function uploadVersion(selected: File) {
    const form = new FormData();
    form.append('file', selected);
    setWorking(true);
    setError('');
    try {
      const response = await clientFetch(`/api/uploads/${encodeURIComponent(file.id)}/versions`, {
        method: 'PUT',
        body: form,
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not save this version.');
      }
      libraryChanged(userId);
      onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save this version.');
    } finally {
      setWorking(false);
      if (input.current) input.current.value = '';
    }
  }

  async function restore(id: string) {
    setWorking(true);
    setError('');
    try {
      const response = await clientFetch(
        `/api/uploads/${encodeURIComponent(file.id)}/versions/${encodeURIComponent(id)}/restore`,
        { method: 'POST' },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not restore this version.');
      }
      libraryChanged(userId);
      onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not restore this version.');
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="version-history">
      <h3>Version history</h3>
      <p>Current revision {file.revision}</p>
      <button className="version-upload" disabled={working} onClick={() => input.current?.click()}>
        <Upload size={15} /> Upload a new version
      </button>
      <input
        ref={input}
        type="file"
        hidden
        onChange={(event) => {
          const selected = event.target.files?.[0];
          if (selected) void uploadVersion(selected);
        }}
      />
      <ul>
        {items.map((version) => (
          <li key={version.id} className={version.current ? 'is-current' : ''}>
            <span className="version-mark">{version.current ? <Check size={14} /> : <span />}</span>
            <span className="version-text">
              <strong>{version.current ? 'Current version' : version.name}</strong>
              <small>
                {time(version.createdAt)} · {(version.size / 1024).toFixed(1)} kB
              </small>
            </span>
            {!version.current && (
              <button
                disabled={working}
                onClick={() => void restore(version.id)}
                aria-label="Restore version"
              >
                <RotateCcw size={14} /> Restore
              </button>
            )}
          </li>
        ))}
        {!items.length && <li>No versions yet.</li>}
      </ul>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
