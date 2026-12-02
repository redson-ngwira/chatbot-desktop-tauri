import { Channel, invoke } from '@tauri-apps/api/core';
import { useEffect, useRef, useState } from 'react';

type PreviewEvent =
  | { type: 'loading' }
  | { type: 'loaded'; address: string }
  | { type: 'blocked' }
  | { type: 'closed' };

type PreviewAction = { type: 'navigate'; address: string } | { type: 'reload' } | { type: 'focus' };

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function closeWindow(id: string) {
  return invoke('code_close_preview', { id });
}

export function useProjectPreview(scope: string, accountId: string) {
  const [address, setAddress] = useState('');
  const [loadedAddress, setLoadedAddress] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'open'>('idle');
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<string | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    setAddress('');
    setLoadedAddress('');
    setStatus('idle');
    setOpening(false);
    setError('');
    return () => {
      const id = active.current;
      active.current = null;
      pending.current = false;
      if (id) void closeWindow(id).catch(() => undefined);
    };
  }, [scope]);

  async function control(action: PreviewAction) {
    const id = active.current;
    if (!id || pending.current) return;
    setError('');
    try {
      await invoke('code_control_preview', { id, action });
    } catch (problem) {
      if (active.current === id) setError(message(problem));
    }
  }

  async function open() {
    const target = address.trim();
    if (!target || !scope || pending.current) return;
    if (active.current) {
      await control({ type: 'navigate', address: target });
      return;
    }

    const id = crypto.randomUUID();
    active.current = id;
    pending.current = true;
    setOpening(true);
    setStatus('loading');
    setError('');
    const events = new Channel<PreviewEvent>((event) => {
      if (active.current !== id) return;
      switch (event.type) {
        case 'loading':
          setStatus('loading');
          break;
        case 'loaded':
          setStatus('open');
          setLoadedAddress(event.address);
          break;
        case 'blocked':
          setStatus('open');
          setError('This preview stays on its original local site. Close it to open another site.');
          break;
        case 'closed':
          active.current = null;
          pending.current = false;
          setOpening(false);
          setLoadedAddress('');
          setStatus('idle');
          break;
      }
    });

    try {
      await invoke('code_open_preview', {
        request: { id, accountId, address: target },
        events,
      });
      // A folder or profile switch can happen while the native window opens.
      if (active.current !== id) await closeWindow(id);
    } catch (problem) {
      if (active.current === id) {
        setError(message(problem));
        active.current = null;
        pending.current = false;
        setOpening(false);
        setStatus('idle');
      }
    } finally {
      if (active.current === id) {
        pending.current = false;
        setOpening(false);
      }
    }
  }

  async function close() {
    const id = active.current;
    if (!id || pending.current) return;
    try {
      await closeWindow(id);
      if (active.current === id) {
        active.current = null;
        setLoadedAddress('');
        setStatus('idle');
      }
      setError('');
    } catch (problem) {
      if (active.current === id) setError(message(problem));
    }
  }

  return { address, setAddress, loadedAddress, status, opening, error, open, close, control };
}
