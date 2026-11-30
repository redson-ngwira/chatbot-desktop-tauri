import { useEffect, useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';

// Background learning stays quiet unless it actually commits a change.
export default function MemoryActivity({ id, createdAt }: { id: string; createdAt: number }) {
  const [changed, setChanged] = useState(0);
  useEffect(() => {
    setChanged(0);
    if (Date.now() - createdAt > 60000) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    async function poll() {
      try {
        const job = await workspace.memoryJob(id, controller.signal);
        if (controller.signal.aborted) return;
        if (job.status === 'complete') setChanged(job.changed);
        else if ((job.status === 'queued' || job.status === 'running') && ++attempts < 24)
          timer = setTimeout(() => void poll(), 2500);
      } catch {
        // Learning failures must not turn a successful chat into an error banner.
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, createdAt]);
  return changed > 0 ? (
    <p className="memory-notice" role="status">
      Memory updated
    </p>
  ) : null;
}
