import { parsePresentation } from '../../shared/lib/presentation';
import { downloadText } from '../../shared/lib/api';
import { clientError } from '../../shared/lib/client';
import type { Conversation, Message } from '../../shared/types';

export function conversationText(
  current: Conversation,
  messages: Message[],
  includeFileContents = true,
) {
  const text =
    `# ${current.title}\n\n` +
    messages
      .map(
        (m) =>
          `## ${m.role === 'user' ? 'You' : 'Redchats'}\n\n${m.content}${m.status === 'complete' && m.meta?.presentation && m.meta.presentation.fallback !== m.content ? '\n\n' + (parsePresentation(m.meta.presentation)?.fallback ?? '') : ''}${m.meta?.sources?.length ? '\n\nSources:\n' + m.meta.sources.map((s) => `- [${s.title}](${s.url})`).join('\n') : ''}${m.attachments?.length ? '\n\n' + m.attachments.map((f) => `### ${f.name}\n\n${includeFileContents ? f.content || 'Attached file' : 'Attached file'}`).join('\n\n') : ''}`,
      )
      .join('\n\n---\n\n');
  return text;
}

export function exportConversation(current: Conversation, messages: Message[]) {
  void downloadText(
    `${current.title.replace(/[^a-zA-Z0-9 -]/g, '').slice(0, 70) || 'redchats-chat'}.md`,
    conversationText(current, messages),
  ).catch(clientError);
}
