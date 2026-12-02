import { useCallback, useEffect, useState } from 'react';
import {
  newTask,
  readHistory,
  taskTitle,
  writeHistory,
  type CodeTask,
  type TaskHistory,
} from '../taskHistory';

interface ScopedHistory {
  scope: string;
  history: TaskHistory;
  readable: boolean;
}

function emptyHistory(): TaskHistory {
  return { activeId: '', tasks: [] };
}

export function useCodeTaskHistory(scope: string) {
  const [saved, setSaved] = useState<ScopedHistory>({
    scope: '',
    history: emptyHistory(),
    readable: false,
  });
  const [storageError, setStorageError] = useState('');

  useEffect(() => {
    let current = true;
    setStorageError('');
    setSaved({ scope, history: emptyHistory(), readable: false });
    if (!scope) return;

    void readHistory(scope)
      .then((history) => {
        if (current) setSaved({ scope, history, readable: true });
      })
      .catch(() => {
        if (current) setStorageError('Saved tasks could not be read. Existing task history was left in place.');
      });
    return () => { current = false; };
  }, [scope]);

  const ready = !!scope && saved.scope === scope && saved.readable;
  useEffect(() => {
    if (!ready) return;
    let current = true;
    void writeHistory(scope, saved.history)
      .then(() => { if (current) setStorageError(''); })
      .catch(() => {
        if (current) {
          setStorageError(
            'Could not save this task on this device. Keep this window open to retain your work.',
          );
        }
      });
    return () => { current = false; };
  }, [ready, saved.history, scope]);

  const update = useCallback(
    (edit: (history: TaskHistory) => TaskHistory) => {
      setSaved((current) => {
        if (!scope || current.scope !== scope || !current.readable) return current;
        return { ...current, history: edit(current.history) };
      });
    },
    [scope],
  );

  const editTask = useCallback(
    (edit: (task: CodeTask) => Partial<CodeTask>) => {
      update((history) => {
        const active = history.tasks.find((task) => task.id === history.activeId);
        const task = active ?? newTask();
        const next = { ...task, ...edit(task), updatedAt: Date.now() };
        return {
          activeId: next.id,
          tasks: [next, ...history.tasks.filter((item) => item.id !== next.id)],
        };
      });
    },
    [update],
  );

  function startTask(model: string) {
    update((history) => {
      const active = history.tasks.find((task) => task.id === history.activeId);
      if (active && !active.turns.length && !active.draft.trim()) return history;
      const task = newTask(model);
      return { activeId: task.id, tasks: [task, ...history.tasks] };
    });
  }

  function openTask(id: string) {
    update((history) =>
      history.tasks.some((task) => task.id === id) ? { ...history, activeId: id } : history,
    );
  }

  const history = ready ? saved.history : undefined;
  const task = history?.tasks.find((item) => item.id === history.activeId);
  return {
    task,
    ready,
    storageError,
    tasks: history?.tasks.map((item) => ({ id: item.id, title: taskTitle(item) })) ?? [],
    editTask,
    startTask,
    openTask,
  };
}
