import { useCallback, useEffect, useRef, useState } from 'react';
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

export function useProjectTerminal({ scope, accountId, projectRoot, visible }: {
  scope: string;
  accountId: string;
  projectRoot: string;
  visible: boolean;
}) {
  const shown = useRef(visible);
  shown.current = visible;
  const mount = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState<{ scope: string; id: string }>();
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const inputSuspended = useRef(false);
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
      if (!running || disposed || inputSuspended.current) return;
      const size = new TextEncoder().encode(data).length;
      if (pendingBytes + size > 32 * 1024) {
        setError('Input is too large. Paste a smaller section.');
        return;
      }
      pendingBytes += size;
      written = written
        .then(async () => {
          if (!disposed && running && !inputSuspended.current) await invoke('terminal_write', { id, bytes: data });
        })
        .catch((failure: unknown) => {
          if (!disposed) setError(String(failure));
        })
        .finally(() => {
          pendingBytes -= size;
        });
    });

    void invoke('terminal_start', { id, accountId, projectRoot, ...dimensions(terminal), events: channel })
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
        if (shown.current) terminal.focus();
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
  }, [accountId, current, projectRoot]);

  const start = useCallback(() => {
    if (!scope) return;
    inputSuspended.current = false;
    setError('');
    setStatus('opening');
    setRun({ scope, id: crypto.randomUUID() });
  }, [scope]);

  function close() {
    if (status !== 'connected' || !current) {
      setRun(undefined);
      setStatus('idle');
      setError('');
      return;
    }
    inputSuspended.current = true;
    setStatus('closing');
    void invoke('terminal_close', { id: current.id })
      .then(() => {
        setStatus('closed');
        setError('');
      })
      .catch((failure: unknown) => {
        inputSuspended.current = false;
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
