import { useEffect, useState, type ReactNode } from 'react';
import {
  Braces,
  File,
  FileSpreadsheet,
  FileText,
  Image,
  Music2,
  Video,
  Presentation,
} from 'lucide-react';
import type { Attachment } from '../../shared/types';
import { useFileURL } from '../../shared/ui/PrivateMedia';
import DownloadLink from '../../shared/ui/DownloadLink';
import { filePresentation } from '../library/filePresentation';
import { mediaKind } from './mediaKind';
import './attachment-tiles.css';

const appearances = {
  pdf: { icon: FileText, label: 'PDF' },
  doc: { icon: FileText, label: 'Word' },
  sheet: { icon: FileSpreadsheet, label: 'Spreadsheet' },
  slides: { icon: Presentation, label: 'Slides' },
  video: { icon: Video, label: 'Video' },
  audio: { icon: Music2, label: 'Audio' },
  text: { icon: Braces, label: 'Text & code' },
  file: { icon: File, label: 'File' },
};

export function attachmentIsImage(file: Attachment) {
  return !!file.mime?.startsWith('image/') || /\.(?:png|jpe?g|webp)$/i.test(file.name);
}

export function canPreviewAttachment(file: Attachment) {
  return attachmentIsImage(file) || !!mediaKind(file);
}

function appearance(file: Attachment) {
  const playable = mediaKind(file);
  if (playable) return playable;
  const ext = file.name.split('.').pop()?.toLowerCase();
  const { tone } = filePresentation({ name: file.name, mime: file.mime ?? '' });
  if (tone === 'pdf' || ext === 'pdf') return 'pdf';
  if (tone === 'spreadsheet' || ext === 'xlsx' || ext === 'csv') return 'sheet';
  if (ext === 'pptx' || file.mime?.includes('presentationml')) return 'slides';
  if (tone === 'document' || ext === 'docx') return 'doc';
  return tone === 'text' ? 'text' : 'file';
}

export function useLocalAttachmentURL(local?: File) {
  const [preview, setPreview] = useState<{ file: File; url: string }>();
  useEffect(() => {
    if (!local) return;
    const url = URL.createObjectURL(local);
    setPreview({ file: local, url });
    return () => URL.revokeObjectURL(url);
  }, [local]);
  return preview?.file === local ? preview?.url : undefined;
}

function AttachmentImage({ file, local }: { file: Attachment; local?: File }) {
  const localURL = useLocalAttachmentURL(local);
  const [errorURL, setErrorURL] = useState('');
  const [fullImage, setFullImage] = useState(false);
  const path = !local && file.id ? `/api/uploads/${file.id}` : '';
  const remote = useFileURL(path && !fullImage ? `${path}/thumbnail` : path);
  useEffect(() => {
    if (path && remote.error) setFullImage(true);
  }, [path, remote.error]);
  const src = local ? localURL : remote.url;
  if (!src || remote.error || src === errorURL)
    return (
      <span className="attachment-image-fallback">
        <Image size={22} aria-hidden="true" />
      </span>
    );
  return (
    <img
      alt=""
      src={src}
      decoding="async"
      loading={local ? 'eager' : 'lazy'}
      onError={() => {
        if (path && !fullImage) setFullImage(true);
        else setErrorURL(src);
      }}
    />
  );
}

export default function AttachmentTile({
  file,
  local,
  status,
  actions,
  onOpen,
  href,
}: {
  file: Attachment;
  local?: File;
  status?: ReactNode;
  actions?: ReactNode;
  onOpen?: () => void;
  href?: string;
}) {
  const image = attachmentIsImage(file);
  const kind = appearance(file);
  const { icon: Icon, label } = appearances[kind];
  const body = image ? (
    <AttachmentImage file={file} local={local} />
  ) : (
    <>
      <span className={`attachment-kind attachment-kind-${kind}`}>
        <Icon size={19} aria-hidden="true" />
      </span>
      <span className="attachment-name">
        <strong>{file.name}</strong>
        <small>{label}</small>
      </span>
    </>
  );
  return (
    <div
      className={`attachment-tile ${image ? 'attachment-tile-image' : 'attachment-tile-file'} ${actions ? 'has-attachment-actions' : ''}`}
      title={file.name}
    >
      {onOpen ? (
        <button
          className="attachment-tile-body"
          type="button"
          onClick={onOpen}
          aria-label={`Open ${file.name}`}
        >
          {body}
        </button>
      ) : href ? (
        <DownloadLink
          className="attachment-tile-body"
          href={href}
          download={file.name}
          aria-label={`Download ${file.name}`}
        >
          {body}
        </DownloadLink>
      ) : (
        <div
          className="attachment-tile-body"
          aria-label={image ? file.name : undefined}
          role={image ? 'img' : undefined}
        >
          {body}
        </div>
      )}
      {status}
      {actions && <div className="attachment-tile-actions">{actions}</div>}
    </div>
  );
}
