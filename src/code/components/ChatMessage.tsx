import { Terminal } from 'lucide-react';
import { MarkdownContent } from '@workspace/chat-ui';
import type { Turn } from '../types';

export default function ChatMessage({ turn }: { turn: Turn }) {
  if (turn.role === 'tool') {
    return (
      <div className={`code-activity${turn.failed ? ' is-failed' : ''}`}>
        <Terminal size={14} aria-hidden />
        <details open={turn.failed || undefined}>
          <summary>{turn.failed ? 'Local tool failed' : 'Local tool result'}</summary>
          <pre>{turn.content}</pre>
        </details>
      </div>
    );
  }
  if (turn.role === 'user') {
    return (
      <article className="code-message code-message-user">
        <strong>You</strong>
        <p>{turn.content}</p>
      </article>
    );
  }
  if (!turn.content && turn.calls?.length) return null;
  return (
    <article className="code-message code-message-assistant">
      <strong>Redchats</strong>
      <MarkdownContent content={turn.content} showSourceDetails={false} />
    </article>
  );
}
