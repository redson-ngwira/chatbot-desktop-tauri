import { Channel, invoke } from '@tauri-apps/api/core';
import { useEffect, useRef, useState } from 'react';

export type Viewport = 'phone' | 'tablet' | 'desktop';

type PreviewEvent =
  | { type: 'loading' }
  | { type: 'loaded'; address: string }
  | { type: 'title'; text: string }
  | { type: 'viewport'; width: number; height: number }
  | { type: 'blocked' }
  | { type: 'closed' };

type PreviewAction =
  | { type: 'navigate'; address: string }
  | { type: 'viewport'; preset: Viewport }
  | { type: 'reload' | 'focus' | 'back' | 'forward' };

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function closeWindow(id: string) {
  return invoke('code_close_preview', { id });
}

export function useProjectPreview(scope: string, accountId: string, projectRoot: string) {
  const [address, setAddress] = useState('');
  const [loadedAddress, setLoadedAddress] = useState('');
  const [title, setTitle] = useState('');
  const [viewport, setViewport] = useState<Viewport>('desktop');
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>();
  const editedAddress = useRef(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'open'>('idle');
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<string | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    setAddress('');
    editedAddress.current = false;
    setLoadedAddress('');
    setTitle('');
    setDimensions(undefined);
    setViewport('desktop');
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
    if (!id || pending.current) return false;
    setError('');
    try {
      await invoke('code_control_preview', { id, action });
      return active.current === id;
    } catch (problem) {
      if (active.current === id) setError(message(problem));
      return false;
    }
  }

  async function open() {
    const target = address.trim();
    if (!target || !scope || pending.current) return;
    editedAddress.current = false;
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
          if (!editedAddress.current) setAddress(event.address);
          break;
        case 'title':
          setTitle(event.text);
          break;
        case 'viewport':
          setDimensions({ width: event.width, height: event.height });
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
          setTitle('');
          setDimensions(undefined);
          setStatus('idle');
          break;
      }
    });

    try {
      await invoke('code_open_preview', {
        request: { id, accountId, projectRoot, address: target, viewport },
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
        setTitle('');
        setDimensions(undefined);
        setStatus('idle');
      }
      setError('');
    } catch (problem) {
      if (active.current === id) setError(message(problem));
    }
  }

  async function changeViewport(preset: Viewport) {
    if (!active.current || await control({ type: 'viewport', preset })) setViewport(preset);
  }

  function editAddress(next: string) {
    editedAddress.current = true;
    setAddress(next);
  }

  return { id: active.current, address, editAddress, loadedAddress, title, viewport, dimensions, changeViewport,
    status, opening, error, open, close, control };
}
