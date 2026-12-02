import { useEffect, useRef, useState } from 'react';
import { Channel, invoke } from '@tauri-apps/api/core';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';

type TerminalEvent =
  | { type: 'output'; data: string }
  | { type: 'exit'; status: number | null }
  | { type: 'error'; message: string };

type Status = 'idle' | 'opening' | 'connected' | 'closing' | 'closed' | 'failed';

function bytes(data: string) {
  return Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
}

function dimensions(term: Terminal) {
  return {
    cols: Math.max(2, Math.min(500, term.cols)),
    rows: Math.max(2, Math.min(300, term.rows)),
  };
}

export function useProjectTerminal({ scope, accountId }: { scope: string; accountId: string }) {
  const mount = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState<{ scope: string; id: string }>();
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const focus = useRef<(() => void) | undefined>(undefined);
  const current = run?.scope === scope ? run : undefined;

  useEffect(() => {
    const element = mount.current;
    if (!element || !current) return;

    let disposed = false;
    let running = false;
    let exited = false;
    let requestInFlight = true;
    let written = Promise.resolve();
    let pendingBytes = 0;
    const { id } = current;
    const terminal = new Terminal({
      allowProposedApi: false,
      cursorBlink: true,
      convertEol: false,
      fontSize: 13,
      screenReaderMode: true,
      scrollback: 2500,
      theme: { background: '#161a20', foreground: '#e3e8ef', cursor: '#e3e8ef' },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(element);
    focus.current = () => terminal.focus();
    function resize() {
      if (!element?.clientWidth || !element.clientHeight) return;
      fit.fit();
      if (running) {
        void invoke('terminal_resize', { id, ...dimensions(terminal) }).catch(() => undefined);
      }
    }

    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    const channel = new Channel<TerminalEvent>((event) => {
      if (disposed) return;
      if (event.type === 'output') {
        terminal.write(bytes(event.data));
      } else if (event.type === 'exit') {
        exited = true;
        running = false;
        terminal.writeln(
          `\r\nShell exited${event.status === null ? '' : ` (status ${event.status})`}.`,
        );
        setStatus('closed');
      } else {
        setError(event.message);
      }
    });

    const subscription = terminal.onData((data) => {
      if (!running || disposed) return;
      const size = new TextEncoder().encode(data).length;
      if (pendingBytes + size > 32 * 1024) {
        setError('Input is too large. Paste a smaller section.');
        return;
      }
      pendingBytes += size;
      written = written
        .then(async () => {
          if (!disposed && running) await invoke('terminal_write', { id, bytes: data });
        })
        .catch((failure: unknown) => {
          if (!disposed) setError(String(failure));
        })
        .finally(() => {
          pendingBytes -= size;
        });
    });

    void invoke('terminal_start', { id, accountId, ...dimensions(terminal), events: channel })
      .then(async () => {
        requestInFlight = false;
        if (disposed) {
          await invoke('terminal_close', { id });
          return;
        }
        if (exited) return;
        running = true;
        setStatus('connected');
        resize();
        terminal.focus();
      })
      .catch((failure: unknown) => {
        requestInFlight = false;
        if (!disposed) {
          setError(String(failure));
          setStatus('failed');
        }
      });

    return () => {
      disposed = true;
      running = false;
      focus.current = undefined;
      observer.disconnect();
      subscription.dispose();
      terminal.dispose();
      if (!requestInFlight) void invoke('terminal_close', { id }).catch(() => undefined);
    };
  }, [accountId, current]);

  function start() {
    setError('');
    setStatus('opening');
    setRun({ scope, id: crypto.randomUUID() });
  }

  function close() {
    if (status !== 'connected' || !current) {
      setRun(undefined);
      setStatus('idle');
      setError('');
      return;
    }
    setStatus('closing');
    void invoke('terminal_close', { id: current.id })
      .then(() => {
        setRun(undefined);
        setStatus('idle');
        setError('');
      })
      .catch((failure: unknown) => {
        setError(String(failure));
        setStatus('connected');
      });
  }

  return {
    mount,

    error: current ? error : '',
    status: current ? status : 'idle',
    start,
    close,
    focus: () => focus.current?.(),
  };
}
