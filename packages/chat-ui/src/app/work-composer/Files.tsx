import { useEffect, useState } from 'react';
import { ArrowUpRight, FileText } from 'lucide-react';
import { libraryAPI } from '../../shared/graphql/library';
import type { Attachment } from '../../shared/types';

export default function WorkFiles({
  search,
  selected,
  attach,
  browse,
}: {
  search: string;
  selected: Attachment[];
  attach: (file: Attachment) => void;
  browse: () => void;
}) {
  const [files, setFiles] = useState<Attachment[]>([]);
  const [status, setStatus] = useState('Loading files…');
  useEffect(() => {
    const controller = new AbortController();
    setStatus('Loading files…');
    setFiles([]);
    const timer = setTimeout(
      () => {
        void libraryAPI
          .list({ search: search.trim(), limit: 12 }, controller.signal)
          .then(({ items }) => {
            if (controller.signal.aborted) return;
            setFiles(items);
            setStatus(items.length ? '' : 'No matching files.');
          })
          .catch(() => {
            if (controller.signal.aborted) return;
            setFiles([]);
            setStatus('Could not load files.');
          });
      },
      search ? 150 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search]);
  return (
    <>
      <div className="work-picker-list">
        {status && <p role="status">{status}</p>}
        {files.map((file) => (
          <button
            key={file.id}
            type="button"
            title={file.name}
            disabled={selected.some(({ id }) => id === file.id)}
            onClick={() => attach(file)}
          >
            <FileText size={15} aria-hidden />
            <span>{file.name}</span>
          </button>
        ))}
      </div>
      <button className="work-picker-footer" type="button" onClick={browse}>
        Browse Library <ArrowUpRight size={14} aria-hidden />
      </button>
    </>
  );
}
