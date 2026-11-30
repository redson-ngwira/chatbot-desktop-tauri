import { Terminal } from 'lucide-react';
import type { Turn } from '../types';

export default function ChatMessage({ turn }: { turn: Turn }) {
  if (turn.role === 'tool') {
    return (
      <div className={`code-activity${turn.failed ? ' is-failed' : ''}`}>
        <Terminal size={14} />
        <span>{turn.toolId ? 'Local tool' : 'Activity'}</span>
        <pre>{turn.content}</pre>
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
  return (
    <article className="code-message code-message-assistant">
      <strong>Redchats</strong>
      <p>{turn.content}</p>
      {turn.calls?.map((call) => (
        <code key={call.id} className="code-call">
          {call.name}
        </code>
      ))}
    </article>
  );
}
