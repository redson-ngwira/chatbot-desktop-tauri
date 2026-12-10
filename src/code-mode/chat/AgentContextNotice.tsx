import { History } from 'lucide-react';
import type { ContextCompactionNotice } from '../app/data.ts';

export default function AgentContextNotice({ notice }: { notice: ContextCompactionNotice }) {
  const counts = [
    notice.olderTurns ? `${notice.olderTurns} earlier ${notice.olderTurns === 1 ? 'turn' : 'turns'}` : '',
    notice.toolRounds ? `${notice.toolRounds} earlier tool ${notice.toolRounds === 1 ? 'round' : 'rounds'}` : '',
  ].filter(Boolean).join(' and ');
  return (
    <div className="cm-context-notice" role="status">
      <History size={13} aria-hidden />
      <span>
        {notice.carriedNotes
          ? `Condensed ${counts} into context notes.`
          : `Omitted ${counts} from the model’s context.`}
      </span>
    </div>
  );
}
