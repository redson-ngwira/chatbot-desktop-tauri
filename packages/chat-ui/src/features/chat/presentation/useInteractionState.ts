import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../shared/lib/api';
import {
  stateSchema,
  parsePresentation,
  type Presentation,
  type PresentationState,
  type WidgetState,
} from '../../../shared/lib/presentation';
import { registerInteractionWriter } from './pendingInteractions';

export function useInteractionState(view: Presentation, savePath?: string) {
  const [state, setState] = useState<PresentationState>(
    () => view.state ?? { revision: 0, blocks: {} },
  );
  const [saving, setSaving] = useState(false),
    [error, setError] = useState('');
  const current = useRef(state),
    revision = useRef(state.revision),
    pending = useRef<PresentationState | null>(null),
    inFlight = useRef<Promise<void> | null>(null),
    blocked = useRef(false),
    conflict = useRef(false),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const endpoint = useRef(savePath);
  endpoint.current = savePath;
  const flush = useCallback(
    async function flush(): Promise<void> {
      if (inFlight.current) {
        await inFlight.current;
        if (pending.current && !blocked.current) await flush();
        return;
      }
      if (blocked.current || !pending.current || !endpoint.current || !view.id) return;
      const next = pending.current,
        path = endpoint.current;
      pending.current = null;
      setSaving(true);
      const job = (async () => {
        try {
          const saved = stateSchema.parse(
            await api<unknown>(path, {
              method: 'PUT',
              body: JSON.stringify({
                presentationId: view.id,
                state: { ...next, revision: revision.current },
              }),
              keepalive: true,
            }),
          );
          revision.current = saved.revision;
          current.current = { ...current.current, revision: saved.revision };
          setState(current.current);
          setError('');
        } catch (e) {
          pending.current = pending.current ?? next;
          conflict.current = (e as { status?: number }).status === 409;
          blocked.current = true;
          setError(
            conflict.current
              ? 'This response changed elsewhere. Reopen the conversation before saving.'
              : 'Interactions could not be saved. Your changes are still visible here.',
          );
        } finally {
          setSaving(false);
        }
      })();
      inFlight.current = job;
      await job;
      inFlight.current = null;
      if (pending.current && !blocked.current) await flush();
    },
    [view.id],
  );
  const update = useCallback(
    (id: string, change: WidgetState | ((previous: WidgetState) => WidgetState)) => {
      const value =
        typeof change === 'function' ? change(current.current.blocks[id] ?? {}) : change;
      const next = { ...current.current, blocks: { ...current.current.blocks, [id]: value } };
      if (!parsePresentation({ ...view, state: next })) {
        setError(
          'This interaction exceeds the response limits. Remove an added equation or reopen the conversation.',
        );
        return;
      }
      current.current = next;
      setState(next);
      if (!endpoint.current) return;
      pending.current = next;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 500);
    },
    [flush, view],
  );
  const retry = useCallback(() => {
    if (conflict.current) return;
    blocked.current = false;
    setError('');
    void flush();
  }, [flush]);
  useEffect(() => {
    const unregister = registerInteractionWriter(async () => {
      await flush();
      return !endpoint.current || !pending.current;
    });
    const pagehide = () => {
      void flush();
    };
    window.addEventListener('pagehide', pagehide);
    return () => {
      unregister();
      window.removeEventListener('pagehide', pagehide);
      clearTimeout(timer.current);
      void flush();
    };
  }, [flush]);
  return { state, update, saving, error, retry, canRetry: !conflict.current };
}
