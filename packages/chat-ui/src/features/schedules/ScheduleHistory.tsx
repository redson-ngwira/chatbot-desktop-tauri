'use client';

import { useEffect, useState } from 'react';
import { workAPI, type Run } from './api';
import { schedulePath } from './schedule';

export default function ScheduleHistory({
  scheduleId,
  onOpenChat,
}: {
  scheduleId: string;
  onOpenChat: (id: string, run?: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const [history, setHistory] = useState<Run[]>();
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const data = await workAPI<Run[]>(`${schedulePath(scheduleId)}/history`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setHistory(data);
        setError(false);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 5000);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [open, scheduleId]);

  return (
    <details
      className="work-activity"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Run history</summary>
      {error ? (
        <p role="status" className="work-error">
          History is temporarily unavailable.
        </p>
      ) : history?.length ? (
        <ol className="work-activity-list">
          {history.map((run) => (
            <li key={run.id}>
              <button
                type="button"
                className="work-text-action"
                onClick={() => onOpenChat(run.conversationId, run.id)}
              >
                {new Date(run.createdAt * 1000).toLocaleString()}
              </button>
              <span className="work-state">{run.state}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="work-muted">{history ? 'No runs yet.' : 'Loading history…'}</p>
      )}
    </details>
  );
}
