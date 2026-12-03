import { useCallback, useEffect, useRef, useState } from 'react';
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
}

export function useCodeTaskHistory(scope: string) {
  const [saved, setSaved] = useState<ScopedHistory>();
  const current = useRef<ScopedHistory | undefined>(undefined);
  const [storageError, setStorageError] = useState('');

  const save = useCallback((snapshot: ScopedHistory, durable = false) => {
    const write = writeHistory(snapshot.scope, snapshot.history, durable);
    void write.then(
      () => { if (current.current === snapshot) setStorageError(''); },
      () => {
        if (current.current === snapshot) {
          setStorageError('Could not save this task on this device. Keep this window open to retain your work.');
        }
      },
    );
    return write;
  }, []);

  useEffect(() => {
    let loading = true;
    setStorageError('');
    setSaved(undefined);
    if (!scope) return;
    void readHistory(scope).then((history) => {
      if (!loading) return;
      const snapshot = { scope, history };
      current.current = snapshot;
      setSaved(snapshot);
      // Save the migrated history and any reconciled interrupted actions.
      void save(snapshot);
    }).catch(() => {
      if (loading) setStorageError('Saved tasks could not be read. Existing task history was left in place.');
    });
    return () => {
      loading = false;
      if (current.current?.scope === scope) current.current = undefined;
    };
  }, [scope, save]);

  const update = useCallback((
    edit: (history: TaskHistory) => TaskHistory,
    durable = false,
  ): Promise<void> => {
    const snapshot = current.current;
    if (!scope || snapshot?.scope !== scope) {
      return durable ? Promise.reject(new Error('This coding task is no longer open.')) : Promise.resolve();
    }
    let history: TaskHistory;
    try {
      history = edit(snapshot.history);
    } catch (error) {
      return Promise.reject(error);
    }
    const next = { scope, history };
    current.current = next;
    setSaved(next);
    return save(next, durable);
  }, [scope, save]);

  const editTask = useCallback((edit: (task: CodeTask) => Partial<CodeTask>, requiredTaskId?: string) =>
    update((history) => {
      const active = history.tasks.find((task) => task.id === history.activeId);
      if (requiredTaskId && active?.id !== requiredTaskId) {
        throw new Error('This coding task is no longer open.');
      }
      const task = active ?? newTask();
      const next = { ...task, ...edit(task), updatedAt: Date.now() };
      return {
        activeId: next.id,
        tasks: [next, ...history.tasks.filter((item) => item.id !== next.id)],
      };
    }, requiredTaskId !== undefined),
  [update]);

  function startTask(model: string) {
    void update((history) => {
      const active = history.tasks.find((task) => task.id === history.activeId);
      if (active && !active.turns.length && !active.draft.trim()) return history;
      const task = newTask(model);
      return { activeId: task.id, tasks: [task, ...history.tasks] };
    });
  }

  function openTask(id: string) {
    void update((history) =>
      history.tasks.some((task) => task.id === id) ? { ...history, activeId: id } : history,
    );
  }

  const getTask = useCallback((id: string) => {
    const snapshot = current.current;
    if (snapshot?.scope !== scope || snapshot.history.activeId !== id) return;
    return snapshot.history.tasks.find((item) => item.id === id);
  }, [scope]);

  const history = saved?.scope === scope ? saved.history : undefined;
  const task = history?.tasks.find((item) => item.id === history.activeId);
  return {
    task,
    ready: !!history,
    storageError,
    tasks: history?.tasks.map((item) => ({ id: item.id, title: taskTitle(item), pending: !!item.pendingApproval })) ?? [],
    editTask,
    getTask,
    startTask,
    openTask,
  };
}
