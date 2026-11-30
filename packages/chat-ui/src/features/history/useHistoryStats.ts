import { useEffect, useState } from 'react';
import { historyAPI } from './api';
import { subscribeHistory } from './events';
export function useHistoryStats() {
  const [stats, setStats] = useState<{ active: number; archived: number; total: number } | null>(
    null,
  );
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => subscribeHistory(() => setVersion((value) => value + 1)), []);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    historyAPI
      .stats(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setStats(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [version]);
  return { stats, error, reload: () => setVersion((value) => value + 1) };
}
