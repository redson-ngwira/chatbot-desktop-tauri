import { useEffect, useState } from 'react';
import { api } from '../../../shared/lib/api';

type UsageWindow = {
  usedTokens: number;
  limitTokens: number | null;
  requests: number;
  missingUsage: number;
  resetsAt: number;
};
type AgentUsageSnapshot = { plan: string; fiveHour: UsageWindow; weekly: UsageWindow };

export default function AgentUsage() {
  const [usage, setUsage] = useState<AgentUsageSnapshot>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => api<AgentUsageSnapshot>('/agent/usage', { signal: controller.signal })
      .then((value) => {
        if (controller.signal.aborted) return;
        setUsage(value);
        setError(false);
      }, () => { if (!controller.signal.aborted) setError(true); });
    void refresh();
    const interval = setInterval(() => void refresh(), 30_000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [attempt]);

  if (error) return <p>Couldn’t load Agent usage. <button type="button" onClick={() => setAttempt((n) => n + 1)}>Retry</button></p>;
  if (!usage) return <p role="status">Loading Agent usage…</p>;
  const windows = [['Five hours', usage.fiveHour], ['This week', usage.weekly]] as const;
  return (
    <>
      <p><strong>{usage.plan}</strong> · Desktop Agent</p>
      {windows.map(([label, window]) => (
        <div key={label}>
          <p><strong>{label}</strong> · {window.usedTokens.toLocaleString()} tokens
            {window.limitTokens === null ? '' : ` of ${window.limitTokens.toLocaleString()}`}
          </p>
          {window.limitTokens !== null ? (
            <progress aria-label={label} value={Math.min(window.usedTokens, window.limitTokens)} max={window.limitTokens} />
          ) : null}
          <p>{window.requests.toLocaleString()} model requests · Resets {new Date(window.resetsAt * 1000).toLocaleString()}</p>
          {window.missingUsage > 0 ? <p>{window.missingUsage} requests had no provider token counts.</p> : null}
        </div>
      ))}
    </>
  );
}
