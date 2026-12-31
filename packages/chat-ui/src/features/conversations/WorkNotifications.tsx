import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { api } from '../../shared/lib/api';
import './work-notifications.css';

interface Notice {
  runId: string;
  conversationId: string;
  title: string;
  kind: string;
  createdAt: number;
  read: boolean;
}

const labels: Record<string, string> = {
  completed: 'Task completed',
  failed: 'Task needs attention',
  interrupted: 'Task interrupted',
  plan_review: 'Plan ready for review',
};

export default function WorkNotifications({ onOpen }: { onOpen: (conversationId: string, runId: string) => void }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState<string>();
  const surface = useRef<HTMLDetailsElement>(null);
  const controller = useRef<AbortController>(null);
  const unread = notices.filter((notice) => !notice.read).length;

  useEffect(() => {
    const lifecycle = new AbortController();
    controller.current = lifecycle;
    let timer: ReturnType<typeof setTimeout>;
    let fetching = false;
    async function refresh() {
      if (fetching || document.hidden || lifecycle.signal.aborted) return;
      clearTimeout(timer);
      fetching = true;
      try {
        const next = await api<Notice[]>('/work/notifications', { signal: lifecycle.signal });
        if (!lifecycle.signal.aborted) {
          setNotices(next);
          setLoaded(true);
          setError(false);
        }
      } catch {
        if (!lifecycle.signal.aborted) setError(true);
      } finally {
        fetching = false;
        if (!lifecycle.signal.aborted && !document.hidden) timer = setTimeout(() => void refresh(), 25_000);
      }
    }
    void refresh();
    const outside = (event: Event) => {
      if (surface.current?.open && !surface.current.contains(event.target as Node))
        surface.current.open = false;
    };
    document.addEventListener('visibilitychange', refresh);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      lifecycle.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, []);

  async function markRead(notice: Notice) {
    setPending(`${notice.runId}:${notice.kind}`);
    try {
      await api(`/work/runs/${encodeURIComponent(notice.runId)}/notifications/${encodeURIComponent(notice.kind)}/read`, {
        method: 'POST',
        signal: controller.current?.signal,
      });
      setNotices((current) => current.map((item) => item.runId === notice.runId && item.kind === notice.kind
        ? { ...item, read: true } : item));
      setError(false);
    } catch {
      if (!controller.current?.signal.aborted) setError(true);
    } finally {
      if (!controller.current?.signal.aborted) setPending(undefined);
    }
  }

  return (
    <details ref={surface} className="work-notifications" onKeyDown={(event) => {
      if (event.key !== 'Escape' || !surface.current?.open) return;
      event.stopPropagation();
      surface.current?.removeAttribute('open');
      surface.current?.querySelector('summary')?.focus();
    }}>
      <summary className="icon-button" aria-label={unread ? `Work notifications, ${unread} unread` : 'Work notifications'} title="Work notifications">
        <Bell size={17} aria-hidden />
        {unread > 0 ? <span className="work-notification-dot" aria-hidden /> : null}
      </summary>
      <section className="work-notification-panel" aria-label="Work notifications">
        <strong>Work notifications</strong>
        {error ? <p role="status">Work notifications are temporarily unavailable.</p> : null}
        {!error && notices.length === 0 ? <p>{loaded ? 'No notifications yet.' : 'Loading notifications…'}</p> : null}
        <ul>
          {notices.map((notice) => (
            <li key={`${notice.runId}:${notice.kind}`}>
              <button type="button" className="work-notification-link" onClick={() => {
                surface.current?.removeAttribute('open');
                if (!notice.read && !pending) void markRead(notice);
                onOpen(notice.conversationId, notice.runId);
              }}>
                <span>{notice.title}</span>
                <small>{labels[notice.kind] ?? 'Work update'} · {new Date(notice.createdAt < 1e12 ? notice.createdAt * 1000 : notice.createdAt).toLocaleString()}</small>
              </button>
              {!notice.read ? <button type="button" className="work-notification-read"
                disabled={pending != null} onClick={() => void markRead(notice)}>Mark as read</button> : null}
            </li>
          ))}
        </ul>
      </section>
    </details>
  );
}
