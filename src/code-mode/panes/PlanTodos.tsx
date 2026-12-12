// Plan to-dos checklist under the plan document (Cursor
// screenshot 23_07_58: "5 To-dos" header, radio circles, "+ New").
// Purely presentational: the pane owns parsing/saving; adding an
// item hands the text up to be appended to the saved markdown.
import { useState } from 'react';
import { Check, Circle, Plus } from 'lucide-react';
import type { PlanTodo } from './planTodos.ts';

export default function PlanTodos({
  todos,
  onAdd,
}: {
  todos: PlanTodo[];
  /** Append a to-do (pane persists it); absent hides the + New affordance. */
  onAdd?: (text: string) => void | Promise<void>;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  if (todos.length === 0 && !onAdd) return null;

  const submit = () => {
    const text = draft.trim();
    setAdding(false);
    setDraft('');
    if (text) void onAdd?.(text);
  };

  return (
    <section className="rp-plan-todos" aria-label="Plan to-dos">
      <div className="rp-plan-todos-head">
        <span>{todos.length} To-dos</span>
        {onAdd && !adding ? (
          <button type="button" className="rp-btn rp-plan-todo-new" onClick={() => setAdding(true)}>
            <Plus size={12} aria-hidden /> New
          </button>
        ) : null}
      </div>
      <ul className="rp-plan-todos-list">
        {todos.map((todo, i) => (
          <li key={`${todo.text}-${i}`} data-status={todo.status}>
            {todo.status === 'completed' ? (
              <Check size={15} className="rp-plan-todo-done" aria-hidden />
            ) : todo.status === 'in-progress' ? (
              <span className="rp-plan-todo-active" aria-label="In progress" />
            ) : (
              <Circle size={15} className="rp-plan-todo-pending" aria-hidden />
            )}
            <span>{todo.text}</span>
          </li>
        ))}
      </ul>
      {adding ? (
        <input
          className="rp-plan-todo-input"
          aria-label="New to-do"
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit();
            if (event.key === 'Escape') { setAdding(false); setDraft(''); }
          }}
          onBlur={submit}
          placeholder="Describe the step, then press Enter"
        />
      ) : null}
    </section>
  );
}
