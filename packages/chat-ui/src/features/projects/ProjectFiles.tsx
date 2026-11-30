import { useEffect, useRef, useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import { uploadFile } from '../../shared/lib/media';
import DownloadLink from '../../shared/ui/DownloadLink';
import { fileSize } from '../files/FileLibrary';
import type { Attachment } from '../../shared/types';
import { projectChanged, type ProjectDetails } from './state';
const supported = (mime = '') =>
  mime.startsWith('text/') ||
  [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ].includes(mime);
export default function ProjectFiles({
  project,
  userId,
  disabled,
  onReload,
  onWorking,
}: {
  project: ProjectDetails;
  userId: string;
  disabled: boolean;
  onReload: () => void;
  onWorking?: (working: boolean) => void;
}) {
  const [library, setLibrary] = useState<Attachment[]>([]);
  const [selected, setSelected] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    void workspace
      .files(abort.signal)
      .then((values) => {
        if (!abort.signal.aborted) setLibrary(values.filter((f) => supported(f.mime)));
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, [version]);
  async function change(id: string, linked: boolean) {
    if (working || disabled) return;
    setWorking(true);
    onWorking?.(true);
    setError('');
    try {
      await workspace.projectFile(project.id, id, linked);
      if (alive.current) {
        projectChanged({ userId, projectId: project.id });
        setSelected('');
        onReload();
      }
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      onWorking?.(false);
      if (alive.current) setWorking(false);
    }
  }
  async function upload(file?: File) {
    if (!file || working || disabled) return;
    if (file.size > 8 * 1024 * 1024) {
      setError('Choose a file up to 8 MB.');
      return;
    }
    setWorking(true);
    onWorking?.(true);
    setError('');
    const abort = new AbortController();
    controller.current = abort;
    let uploaded = false;
    try {
      const saved = await uploadFile(file, abort.signal);
      uploaded = true;
      if (!saved.id) throw new Error('The upload did not return a file ID.');
      if (abort.signal.aborted) return;
      await workspace.projectFile(project.id, saved.id, true);
      if (alive.current) {
        projectChanged({ userId, projectId: project.id });
        setVersion((v) => v + 1);
        onReload();
      }
    } catch (e) {
      if (alive.current && !abort.signal.aborted) {
        setError(
          `${(e as Error).message}${uploaded ? ' The upload remains in your file library; you can link it below.' : ''}`,
        );
        if (uploaded) setVersion((v) => v + 1);
      }
    } finally {
      onWorking?.(false);
      if (alive.current) setWorking(false);
    }
  }
  const available = library.filter((f) => !project.files.some((link) => link.id === f.id));
  const locked = disabled || working;
  return (
    <section className="project-section">
      <p className="field-help">
        Link up to 20 text, code, Word (.docx) or Excel (.xlsx) files. Responses receive excerpts up
        to 12 KB per file and 48 KB in total, within the conversation context limit. Attach PDFs,
        images and audio to individual messages.
      </p>
      {project.files.map((file) => (
        <div className="library-file" key={file.id}>
          <span>
            <strong>{file.name}</strong>
            <small>{fileSize(file.size)}</small>
          </span>
          <DownloadLink href={`/api/uploads/${file.id}`} download={file.name}>
            Download
          </DownloadLink>
          <button
            className="secondary-button"
            disabled={locked}
            onClick={() => void change(file.id, false)}
          >
            Unlink
          </button>
        </div>
      ))}
      {!project.files.length && <p>No reference files yet.</p>}
      <div className="project-toolbar">
        <select
          aria-label="Choose an existing reference file"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          disabled={locked || project.files.length >= 20}
        >
          <option value="">Choose from your library</option>
          {available.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <button
          className="secondary-button"
          disabled={locked || !selected || project.files.length >= 20}
          onClick={() => void change(selected, true)}
        >
          Link file
        </button>
      </div>
      <label className="project-upload">
        Upload a reference file
        <input
          type="file"
          disabled={locked || project.files.length >= 20}
          accept="text/*,.txt,.md,.csv,.json,.js,.ts,.tsx,.py,.go,.rs,.html,.css,.xml,.yaml,.yml,.docx,.xlsx,.pptx"
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      <p className="field-help">
        Unlinking keeps the upload in your library. Linked files cannot be deleted from the library
        until unlinked.
      </p>
      {working && <p role="status">Updating reference files…</p>}
      {error && (
        <p className="form-error" role="alert">
          {error}{' '}
          <button
            onClick={() => {
              setError('');
              setVersion((v) => v + 1);
            }}
          >
            Reload library
          </button>
        </p>
      )}
    </section>
  );
}
