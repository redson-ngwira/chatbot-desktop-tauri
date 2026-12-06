import { openDetail, type DetailFile } from './store';
import SourceFileMark from '../../files/SourceFileMark';

export default function FilePreviewTabs({
  files,
  active,
}: {
  files: DetailFile[];
  active: string;
}) {
  return (
    <div className="detail-file-tabs" role="tablist" aria-label="Files in this response">
      {files.map((file, index) => (
        <button
          key={file.id}
          id={`detail-tab-${file.id}`}
          type="button"
          role="tab"
          aria-controls="detail-file-content"
          aria-selected={file.id === active}
          tabIndex={file.id === active ? 0 : -1}
          title={file.name}
          onClick={() => openDetail({ kind: 'document', file, files })}
          onKeyDown={(event) => {
            const next = {
              ArrowLeft: (index + files.length - 1) % files.length,
              ArrowRight: (index + 1) % files.length,
              Home: 0,
              End: files.length - 1,
            }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            const target = event.currentTarget.parentElement?.children[next];
            if (target instanceof HTMLButtonElement) {
              target.click();
              target.focus();
            }
          }}
        >
          <SourceFileMark name={file.name} />
          <span className="detail-file-tab-name">{file.name}</span>
        </button>
      ))}
    </div>
  );
}
