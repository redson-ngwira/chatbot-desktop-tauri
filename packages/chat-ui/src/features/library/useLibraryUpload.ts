import { useEffect, useRef, useState } from 'react';
import { uploadFile } from '../../shared/lib/media';
import { libraryChanged } from './events';
import { libraryAPI } from '../../shared/graphql/library';
import { hasServerFeature } from '../../shared/lib/client';
export type UploadEntry = {
  name: string;
  size: number;
  status: 'queued' | 'uploading' | 'processing' | 'saved' | 'failed' | 'cancelled';
  percent: number;
  error?: string;
};
export function useLibraryUpload(
  userId: string,
  onWorking: (value: boolean) => void,
  onUploaded: (id: string) => void,
  folderId?: string,
) {
  const picker = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false),
    [error, setError] = useState('');
  const [entries, setEntries] = useState<UploadEntry[]>([]);
  const update = (index: number, patch: Partial<UploadEntry>) => {
    if (active.current)
      setEntries((previous) =>
        previous.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)),
      );
  };
  const [progress, setProgress] = useState({ completed: 0, total: 0, name: '' });
  const controller = useRef<AbortController | null>(null),
    pending = useRef(false),
    active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      controller.current?.abort();
    };
  }, []);
  async function upload(input: File | File[] | undefined) {
    const files = input ? (Array.isArray(input) ? input : [input]) : [];
    if (!files.length || pending.current) return;
    if (files.length > 20) {
      setError('Upload up to 20 files at a time.');
      return;
    }
    const invalid = files.find((file) => !file.size || file.size > 8 * 1024 * 1024);
    if (invalid) {
      setError(`${invalid.name}: choose a nonempty file under 8 MB.`);
      return;
    }
    pending.current = true;
    setUploading(true);
    onWorking(true);
    setError('');
    setEntries(
      files.map((file) => ({ name: file.name, size: file.size, status: 'queued', percent: 0 })),
    );
    const abort = new AbortController();
    controller.current = abort;
    const saved: string[] = [];
    const failures: string[] = [];
    const direct = hasServerFeature('library-folder-upload');
    try {
      for (let i = 0; i < files.length; i++) {
        if (abort.signal.aborted) break;
        if (active.current) setProgress({ completed: i, total: files.length, name: files[i].name });
        try {
          update(i, { status: 'uploading' });
          const result = await uploadFile(
            files[i],
            abort.signal,
            (percent) =>
              update(i, { percent, status: percent === 100 ? 'processing' : 'uploading' }),
            direct ? { folderId } : false,
          );
          if (!result.id) throw new Error('The upload did not return a file ID.');
          saved.push(result.id);
          if (folderId && !direct) {
            try {
              const file = await libraryAPI.file(result.id, 0, abort.signal);
              await libraryAPI.moveFile(result.id, folderId, file.file.revision);
            } catch (error) {
              throw new Error(
                `Saved in Library, but could not move to the folder: ${(error as Error).message}`,
              );
            }
          }
          update(i, { status: 'saved', percent: 100 });
        } catch (error) {
          update(i, {
            status: abort.signal.aborted ? 'cancelled' : 'failed',
            error: abort.signal.aborted ? undefined : (error as Error).message,
          });
          if (!abort.signal.aborted) failures.push(`${files[i].name}: ${(error as Error).message}`);
        }
      }
    } finally {
      pending.current = false;
      onWorking(false);
      if (saved.length) libraryChanged(userId);
      if (active.current) {
        setUploading(false);
        if (abort.signal.aborted)
          setEntries((previous) =>
            previous.map((entry) =>
              ['queued', 'uploading', 'processing'].includes(entry.status)
                ? { ...entry, status: 'cancelled' }
                : entry,
            ),
          );
        setProgress({ completed: files.length, total: files.length, name: '' });
        if (failures.length)
          setError(
            failures.slice(0, 3).join(' ') +
              (failures.length > 3 ? ` ${failures.length - 3} more uploads failed.` : ''),
          );
        else if (saved.length === 1 && !abort.signal.aborted) onUploaded(saved[0]);
      }
    }
  }
  return {
    picker,
    uploading,
    error,
    progress,
    upload,
    entries,
    dismiss: () => {
      if (!pending.current) setEntries([]);
    },
    cancel: () => controller.current?.abort(),
  };
}
