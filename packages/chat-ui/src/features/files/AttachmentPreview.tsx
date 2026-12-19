import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download } from 'lucide-react';
import type { Attachment } from '../../shared/types';
import DownloadLink from '../../shared/ui/DownloadLink';
import Modal from '../../shared/ui/Modal';
import { useFileURL } from '../../shared/ui/PrivateMedia';
import MediaPlayer from './MediaPlayer';
import { mediaKind } from './mediaKind';
import { useLocalAttachmentURL } from './AttachmentTile';

export default function AttachmentPreview({
  file,
  local,
  onClose,
}: {
  file: Attachment;
  local?: File;
  onClose: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const path = file.id ? `/api/uploads/${file.id}` : '';
  const kind = mediaKind(file);
  const remote = useFileURL(local || kind ? '' : path);
  const localURL = useLocalAttachmentURL(local);
  const src = local ? localURL : remote.url;
  return createPortal(
    <Modal title={file.name} wide className="sent-attachment-modal" onClose={onClose}>
      {kind ? (
        <MediaPlayer name={file.name} kind={kind} path={local ? '' : path} localURL={localURL} />
      ) : remote.error || failed ? (
        <p role="status">Preview unavailable.</p>
      ) : src ? (
        <img src={src} alt={file.name} onError={() => setFailed(true)} />
      ) : (
        <p role="status">Opening preview…</p>
      )}
      {path && (
        <DownloadLink className="secondary-button" href={path} download={file.name}>
          <Download size={15} aria-hidden="true" /> Download
        </DownloadLink>
      )}
    </Modal>,
    document.body,
  );
}
