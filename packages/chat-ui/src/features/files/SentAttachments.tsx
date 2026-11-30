import { useState } from 'react';
import type { Attachment } from '../../shared/types';
import { openDetail } from '../chat/details/store';
import { isMarkdownFile, isOfficeFile } from '../library/filePresentation';
import AttachmentPreview from './AttachmentPreview';
import AttachmentTile, { attachmentIsImage } from './AttachmentTile';
import FileCards from './FileCards';

export default function SentAttachments({ files }: { files: Attachment[] }) {
  if (!files.length) return null;
  const persisted = files.filter((file) => !!file.id);
  const legacy = files.filter((file) => !file.id);
  return (
    <>
      {!!persisted.length && (
        <div className="sent-attachments" role="group" aria-label="Sent attachments">
          {persisted.map((file) => (
            <SentAttachment key={file.id} file={file} />
          ))}
        </div>
      )}
      <FileCards files={legacy} />
    </>
  );
}

function SentAttachment({ file }: { file: Attachment }) {
  const [open, setOpen] = useState(false);
  const path = `/api/uploads/${file.id}`;
  const image = attachmentIsImage(file);
  const audio = file.mime?.startsWith('audio/');
  const document =
    file.id &&
    (isMarkdownFile(file) ||
      isOfficeFile(file.mime) ||
      file.mime?.startsWith('text/') ||
      file.mime === 'application/json')
      ? { ...file, id: file.id }
      : undefined;
  return (
    <>
      <AttachmentTile
        file={file}
        onOpen={
          image || audio
            ? () => setOpen(true)
            : document
              ? () => openDetail({ kind: 'document', file: document })
              : undefined
        }
        href={path}
      />
      {open && <AttachmentPreview file={file} onClose={() => setOpen(false)} />}
    </>
  );
}
