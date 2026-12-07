import { useRef } from 'react';
import { openDetail, type DetailFile } from './store';
import SourceFileMark from '../../files/SourceFileMark';
import './details.css';

/** Minimal shape a preview tab needs; `DetailFile` satisfies it. */
export type PreviewTabFile = { id: string; name: string };

/** Next tab index for a navigation key, or undefined for other keys. */
export function previewTabNextIndex(key: string, index: number, count: number): number | undefined {
  if (count < 1) return undefined;
  const next = {
    ArrowLeft: (index + count - 1) % count,
    ArrowRight: (index + 1) % count,
    Home: 0,
    End: count - 1,
  }[key];
  return next;
}

/**
 * One-response preview-tab strip (A-21c): the files of a single
 * response as a tablist. ArrowLeft/ArrowRight move (with wrap-around),
 * Home/End jump to the ends, and moving activates the tab — the
 * automatic-activation tabs pattern, with a roving tabindex.
 *
 * Controlled by default for hosts mounting it outside the details
 * store: pass `onSelect` and `active`. Without `onSelect` it keeps
 * the existing behaviour of opening the file in the detail panel.
 */
export default function FilePreviewTabs<T extends PreviewTabFile>({
  files,
  active,
  onSelect,
  panelId = 'detail-file-content',
  idPrefix = 'detail-tab',
}: {
  files: T[];
  active: string;
  onSelect?: (file: T) => void;
  panelId?: string;
  idPrefix?: string;
}) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  if (files.length < 2) return null;
  const activate = (index: number) => {
    const file = files[index];
    if (!file) return;
    if (onSelect) onSelect(file);
    else
      openDetail({
        kind: 'document',
        file: file as DetailFile,
        files: files as DetailFile[],
      });
    tabRefs.current[index]?.focus();
  };
  return (
    <div className="detail-file-tabs" role="tablist" aria-label="Files in this response">
      {files.map((file, index) => (
        <button
          key={file.id}
          ref={(node) => {
            tabRefs.current[index] = node;
          }}
          id={`${idPrefix}-${file.id}`}
          type="button"
          role="tab"
          aria-controls={panelId}
          aria-selected={file.id === active}
          tabIndex={file.id === active ? 0 : -1}
          title={file.name}
          onClick={() => activate(index)}
          onKeyDown={(event) => {
            const next = previewTabNextIndex(event.key, index, files.length);
            if (next === undefined) return;
            event.preventDefault();
            activate(next);
          }}
        >
          <SourceFileMark name={file.name} />
          <span className="detail-file-tab-name">{file.name}</span>
        </button>
      ))}
    </div>
  );
}
