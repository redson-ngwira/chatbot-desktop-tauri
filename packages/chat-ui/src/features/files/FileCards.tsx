import { useState } from 'react';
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
  Presentation,
} from 'lucide-react';
import type { Attachment } from '../../shared/types';
import { fileSize } from './FileLibrary';
import { canPreviewDocument, filePresentation } from '../library/filePresentation';
import { openDetail } from '../chat/details/store';
import FileTextPreview from './FileTextPreview';
export default function FileCards({
  files,
  generated = false,
}: {
  files: Attachment[];
  generated?: boolean;
}) {
  if (!files.length) return null;
  return (
    <div className={`file-cards ${generated ? 'generated-files' : ''}`}>
      {files.map((file, i) => (
        <FileCard key={file.id || i} file={file} generated={generated} />
      ))}
    </div>
  );
}

function FileCard({ file, generated }: { file: Attachment; generated: boolean }) {
  const documentId = canPreviewDocument(file) ? file.id : undefined;
  const { label, tone } = filePresentation({ mime: file.mime || '', name: file.name });
  const Mark = file.mime === 'application/pdf'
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
  const audio = file.mime?.startsWith('audio/');
  const media = useFileURL(image || audio ? url : '');
  const [preview, setPreview] = useState(false);
  const openPreview = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (isNativeClient()) {
      event.preventDefault();
      setPreview(true);
    }
  };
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
        {audio && file.id && (
          <audio controls preload="none" src={media.url} aria-label={file.name} />
        )}
        <div className="file-card-info">
          <span
            className="file-card-mark"
            data-type={file.mime?.includes('presentationml') ? 'presentation' : tone}
          >
            <Mark size={19} aria-hidden="true" />
          </span>
          {documentId ? (
            <button
              type="button"
              className="file-card-preview"
              aria-label={`Preview ${file.name}`}
              onClick={() => openDetail({ kind: 'document', file: { ...file, id: documentId } })}
            >
              <strong>{file.name}</strong>
              <small>
                {label}
                {typeof file.size === 'number' ? ` · ${fileSize(file.size)}` : ''}
              </small>
            </button>
          ) : (
            <span>
              <strong>{file.name}</strong>
              <small>
                {label}
                {typeof file.size === 'number' ? ` · ${fileSize(file.size)}` : ''}
              </small>
            </span>
          )}
          {file.id && (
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
        {!image && !audio && !documentId && file.content && (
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
