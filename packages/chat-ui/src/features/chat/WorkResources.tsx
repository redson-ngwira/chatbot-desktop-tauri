import { FileText, Globe } from 'lucide-react';
import type { Attachment, Message } from '../../shared/types';
import { openDetail } from './details/store';
import { validSources } from './rendering/citations';
import { canPreviewDocument } from '../library/filePresentation';

export default function WorkResources({ messages }: { messages: Message[] }) {
  const outputs = new Map<string, Attachment & { id: string }>();

  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    for (const file of message.attachments ?? []) {
      if (file.id) outputs.set(file.id, { ...file, id: file.id });
    }
  }
  const evidence = validSources(messages.flatMap((message) => message.meta?.sources ?? []));

  if (!outputs.size && !evidence.length) return null;

  return (
    <aside className="work-resources" aria-label="Work outputs and sources">
      <details open>
        <summary>Outputs and sources</summary>
        <div className="work-resources-body">
          {outputs.size > 0 && <h3>Outputs</h3>}
          {outputs.size
            ? [...outputs.values()].reverse().map((file) => {
                const label = (
                  <>
                    <FileText size={15} aria-hidden /> <span>{file.name}</span>
                  </>
                );
                return canPreviewDocument(file) ? (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => openDetail({ kind: 'document', file })}
                  >
                    {label}
                  </button>
                ) : (
                  <a
                    key={file.id}
                    href={`/api/uploads/${encodeURIComponent(file.id)}`}
                    download={file.name}
                  >
                    {label}
                  </a>
                );
              })
            : null}
          {evidence.length > 0 && <h3>Sources</h3>}
          {evidence.length ? (
            <button
              type="button"
              onClick={() => openDetail({ kind: 'sources', sources: evidence })}
            >
              <Globe size={15} aria-hidden /> <span>View sources ({evidence.length})</span>
            </button>
          ) : null}
        </div>
      </details>
    </aside>
  );
}
