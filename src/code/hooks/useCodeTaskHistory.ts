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
    setStorageError('');
    if (!scope) {
      setSaved({ scope, history: emptyHistory(), readable: false });
      return;
    }
    try {
      setSaved({ scope, history: readHistory(scope), readable: true });
    } catch {
      setSaved({ scope, history: emptyHistory(), readable: false });
      setStorageError('Saved tasks could not be read. Existing task history was left in place.');
    }
  }, [scope]);

  const ready = !!scope && saved.scope === scope && saved.readable;
  useEffect(() => {
    if (!ready) return;
    try {
      writeHistory(scope, saved.history);
      setStorageError('');
    } catch {
      setStorageError(
        'Could not save this task on this device. Keep this window open to retain your work.',
      );
    }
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
