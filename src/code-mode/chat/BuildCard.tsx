// Plan-build progress header (Cursor screenshots 23_08_12+):
// "Build ≡ <Plan title>" over the current to-do with "n/N"
// progress. Host-owned: appended when a Build starts and updated
// in place by the todo_write tool; this card only renders it.
import { Circle, ListChecks } from 'lucide-react';
import type { ChatMessage } from '../app/data.ts';

type BuildMessage = Extract<ChatMessage, { kind: 'build' }>;

export default function BuildCard({ message }: { message: BuildMessage }) {
  const total = message.todos.length;
  const inProgress = message.todos.findIndex((t) => t.status === 'in-progress');
  const pending = message.todos.findIndex((t) => t.status !== 'completed');
  const current = inProgress >= 0 ? inProgress : pending;
  const doneCount = message.todos.filter((t) => t.status === 'completed').length;
  const subline = total === 0
    ? 'No to-dos'
    : inProgress >= 0 || (current >= 0 && doneCount > 0)
      ? message.todos[current]?.text ?? ''
      : current === -1
        ? message.todos[total - 1]?.text ?? ''
        : `${total} To-dos`;
  const progress = total === 0
    ? ''
    : inProgress >= 0
      ? `${inProgress + 1}/${total}`
      : current === -1
        ? `${total}/${total}`
        : doneCount > 0
          ? `${doneCount + 1}/${total}`
          : '';

  return (
    <div className="cm-build-card" aria-label={`Building ${message.title}`}>
      <div className="cm-build-head">
        <span>Build</span>
        <ListChecks size={14} aria-hidden />
        <span className="cm-build-title">{message.title}</span>
      </div>
      <div className="cm-build-sub">
        <Circle size={13} aria-hidden className="cm-build-circle" />
        <span className="cm-build-current">{subline}</span>
        {progress ? <span className="cm-build-progress">{progress}</span> : null}
      </div>
    </div>
  );
}
