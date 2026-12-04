import type { Attachment, Message } from '../../shared/types';
import { attachmentPolicy } from './composer/attachmentPolicy';

function excerpt(text: string, limit: number) {
  const trimmed = text.trim();
  if (trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '')}\n[Excerpt shortened]`;
}

function referencedFiles(selected: Attachment[], current: Attachment[]) {
  const { maxFiles, maxBytes } = attachmentPolicy();
  const files = [...current];
  const seen = new Set(files.map((file) => file.id).filter(Boolean));
  let bytes = files.reduce((total, file) => total + (file.size ?? 0), 0);
  let skipped = 0;
  for (const file of selected) {
    if (!file.id || seen.has(file.id)) continue;
    const size = file.size ?? 0;
    seen.add(file.id);
    if (files.length >= maxFiles || bytes + size > maxBytes) {
      skipped++;
      continue;
    }
    files.push({ id: file.id, name: file.name, mime: file.mime, size: file.size });
    bytes += size;
  }
  return { files, skipped };
}

export function draftWorkFromReply(messages: Message[], id: string, currentDraft: string, currentFiles: Attachment[]) {
  const index = messages.findIndex((message) => message.id === id && message.role === 'assistant');
  if (index < 0) return;
  const reply = messages[index];
  const prompt = messages.slice(0, index).reverse().find((message) => message.role === 'user');
  if (!reply.content.trim() && !reply.attachments?.some((file) => file.id)) return;
  const sections = [
    currentDraft.trim(),
    prompt?.content.trim() && `### Original request\n${excerpt(prompt.content, 3_000)}`,
    reply.content.trim() && `### Selected reply\n${excerpt(reply.content, 8_000)}`,
  ];
  return {
    draft: sections.filter(Boolean).join('\n\n'),
    ...referencedFiles([...(reply.attachments ?? []), ...(prompt?.attachments ?? [])], currentFiles),
  };
}
