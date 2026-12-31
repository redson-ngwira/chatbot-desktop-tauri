import { useState, useSyncExternalStore } from 'react';
import DownloadLink from '../../shared/ui/DownloadLink';
import { useFileURL } from '../../shared/ui/PrivateMedia';
import { isNativeClient } from '../../shared/lib/client';
import Modal from '../../shared/ui/Modal';
import {
  Braces,
  Download,
  ExternalLink,
  FileArchive,
  FileType,
  FileSpreadsheet,
  FileText,
  Image,
  Music2,
  Video,
  Presentation,
} from 'lucide-react';
import type { Attachment } from '../../shared/types';
import { fileSize } from './FileLibrary';
import { canPreviewDocument, filePresentation } from '../library/filePresentation';
import { detailStore, openDetail, type DetailFile } from '../chat/details/store';
import MediaPlayer from './MediaPlayer';
import { mediaKind } from './mediaKind';
import FileTextPreview from './FileTextPreview';
import SourceFileMark from './SourceFileMark';
import FileBundleDownload from './FileBundleDownload';
import { sourceFileType } from './sourceFile';
export default function FileCards({
  files,
  generated = false,
}: {
  files: Attachment[];
  generated?: boolean;
}) {
  if (!files.length) return null;
  const previewFiles = files.filter(
    (file): file is DetailFile => !!file.id && canPreviewDocument(file),
  );
  const bundleIds = [...new Set(files.flatMap((file) => (file.id ? [file.id] : [])))];
  return (
    <div className={`file-cards ${generated ? 'generated-files' : ''}`}>
      {files.map((file, i) => (
        <FileCard
          key={file.id || i}
          file={file}
          generated={generated}
          previewFiles={previewFiles}
        />
      ))}
      {generated && bundleIds.length > 1 && <FileBundleDownload ids={bundleIds} />}
    </div>
  );
}

function FileCard({
  file,
  generated,
  previewFiles,
}: {
  file: Attachment;
  generated: boolean;
  previewFiles: DetailFile[];
}) {
  const documentId = canPreviewDocument(file) ? file.id : undefined;
  const selected = useSyncExternalStore(
    detailStore.subscribe,
    () => {
      const detail = detailStore.snapshot();
      return !!documentId && detail?.kind === 'document' && detail.file.id === documentId;
    },
    () => false,
  );
  const { label, tone } = filePresentation({ mime: file.mime || '', name: file.name });
  const playable = mediaKind(file);
  const Mark =
    playable === 'video'
      ? Video
      : file.mime === 'application/pdf'
        ? FileType
        : file.mime?.includes('presentationml')
          ? Presentation
          : tone === 'spreadsheet'
            ? FileSpreadsheet
            : tone === 'text'
              ? Braces
              : tone === 'image'
                ? Image
                : tone === 'audio'
                  ? Music2
                  : file.mime === 'application/zip'
                    ? FileArchive
                    : FileText;
  const url = `/api/uploads/${file.id}`;
  const image = file.mime?.startsWith('image/');
  const media = useFileURL(image && file.id ? url : '');
  const [preview, setPreview] = useState(false);
  const openPreview = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (isNativeClient()) {
      event.preventDefault();
      setPreview(true);
    }
  };
  const icon = (
    <span
      className="file-card-mark"
      data-type={file.mime?.includes('presentationml') ? 'presentation' : tone}
    >
      {tone === 'text' && sourceFileType(file.name) ? (
        <SourceFileMark name={file.name} />
      ) : (
        <Mark size={19} aria-hidden="true" />
      )}
    </span>
  );
  const description = (
    <span>
      <strong>{file.name}</strong>
      <small>
        {label}
        {typeof file.size === 'number' ? ` · ${fileSize(file.size)}` : ''}
      </small>
    </span>
  );
  return (
    <>
      <div className={`file-card ${image ? 'file-card-image' : ''}`}>
        {image && file.id && (
          <a
            href={media.url || url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={openPreview}
          >
            <img src={media.url} alt={generated ? 'Generated image' : file.name} loading="lazy" />
          </a>
        )}
        {playable && file.id && (
          <MediaPlayer key={url} name={file.name} kind={playable} path={url} compact />
        )}
        <div className={`file-card-info${documentId ? ' file-card-openable' : ''}`}>
          {documentId ? (
            <button
              type="button"
              className="file-card-preview"
              aria-label={`Preview ${file.name}`}
              aria-pressed={selected}
              onClick={() =>
                openDetail({
                  kind: 'document',
                  file: { ...file, id: documentId },
                  files: previewFiles,
                })
              }
            >
              {icon}
              {description}
            </button>
          ) : (
            <>
              {icon}
              {description}
            </>
          )}
          {file.id && (!generated || image || playable) && (
            <DownloadLink
              className="icon-button"
              href={url}
              download={file.name}
              aria-label={`Download ${file.name}`}
            >
              <Download size={17} />
            </DownloadLink>
          )}
          {image && file.id && (
            <a
              className="icon-button"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open full-size image"
              onClick={openPreview}
            >
              <ExternalLink size={16} />
            </a>
          )}
        </div>
        {generated && !image && !playable && file.id && (
          <DownloadLink className="deliverable-download" href={url} download={file.name}
            aria-label={`Download ${file.name}`}>
            <Download size={16} aria-hidden /> Download {label}
          </DownloadLink>
        )}
        {!image && !playable && !documentId && file.content && (
          <FileTextPreview name={file.name} content={file.content} />
        )}
        {media.error && <p role="status">{media.error}</p>}
      </div>
      {preview && (
        <Modal title={file.name} onClose={() => setPreview(false)} wide>
          <img src={media.url} alt={file.name} style={{ maxWidth: '100%' }} />
        </Modal>
      )}
    </>
  );
}
