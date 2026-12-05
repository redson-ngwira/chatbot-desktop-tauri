import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { dispatchHostAction } from '@workspace/chat-ui';
import { canEdit, captureEditTarget, runEdit, selectModifier } from './editActions';
import { menus, type HostSurface, type MenuItem, type NativeAction } from './menuItems';

export type { HostSurface, NativeAction } from './menuItems';

const applicationShortcuts = Object.values(menus).flat().filter((item) => item.shortcut && !item.edit);
const keys: Record<string, string> = { BracketLeft: '[', BracketRight: ']', Equal: '=', Minus: '-', Slash: '/', Comma: ',' };

function shortcutFor(event: KeyboardEvent) {
  if (event.key === 'F11' && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) return 'F11';
  const primary = selectModifier === '⌘' ? event.metaKey : event.ctrlKey;
  if (!primary || event.altKey) return;
  const key = keys[event.code] ?? event.key.toUpperCase();
  return `${event.shiftKey ? 'Shift+' : ''}${key}`;
}

function menuShortcut(shortcut?: string) {
  if (!shortcut || shortcut === 'F11') return shortcut;
  return `${selectModifier}${shortcut}`;
}

export default function MenuBar({ surface, onSurface, onNative }: {
  surface: HostSurface;
  onSurface: (surface: HostSurface) => void;
  onNative: (action: NativeAction) => Promise<void>;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<Element | null>(null);
  const target = useRef<ReturnType<typeof captureEditTarget>>(undefined);
  const pointerTarget = useRef<ReturnType<typeof captureEditTarget>>(undefined);

  const run = useCallback(async (item: MenuItem) => {
    setOpen(null);
    setNotice('');
    try {
      if (item.edit && target.current) { setNotice(await runEdit(item.edit, target.current)); return; }
      if (item.surface) onSurface(item.surface);
      if (item.action === 'find' && surface === 'code') window.dispatchEvent(new Event('redchats:code-search'));
      else if (item.action === 'toggle-sidebar' && surface === 'code') window.dispatchEvent(new Event('redchats:code-toggle-tasks'));
      else if (item.action) {
        if (surface === 'temporary' && (item.action === 'find' || item.action === 'toggle-sidebar')) {
          onSurface('chat');
        }
        dispatchHostAction(item.action);
      }
      if (item.native) await onNative(item.native);
      if (item.close) await getCurrentWindow().close();
    } catch (problem) {
      setNotice(problem instanceof Error ? problem.message : 'Couldn’t complete that action.');
    }
  }, [onNative, onSurface, surface]);

  useEffect(() => {
    const remember = (event: FocusEvent) => {
      const next = event.target;
      if (next instanceof Element && !root.current?.contains(next)) content.current = next;
    };
    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat) return;
      const item = applicationShortcuts.find((entry) => entry.shortcut === shortcutFor(event));
      if (!item) return;
      event.preventDefault();
      void run(item);
    };
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(null);
    };
    document.addEventListener('focusin', remember);
    document.addEventListener('pointerdown', dismiss);
    window.addEventListener('keydown', shortcut);
    return () => {
      document.removeEventListener('focusin', remember);
      document.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('keydown', shortcut);
    };
  }, [run]);

  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [open]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function show(name: string, button: HTMLButtonElement, fromPointer = false) {
    const captured = fromPointer ? pointerTarget.current : undefined;
    pointerTarget.current = undefined;
    if (name === open) { setOpen(null); return; }
    trigger.current = button;
    const active = document.activeElement;
    target.current = captured ??
      captureEditTarget(active && !root.current?.contains(active) ? active : content.current);
    setOpen(name);
  }

  return (
    <div ref={root} className="host-menu-bar" role="menubar" aria-label="Application menu"
      onKeyDown={(event) => {
        if (!open) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          setOpen(null);
          trigger.current?.focus();
        }
        if (event.key === 'Tab') setOpen(null);
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        const items = [...(panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
        if (!items.length) return;
        event.preventDefault();
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
          (index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
        items[next]?.focus();
      }}>
      {Object.entries(menus).map(([name, items]) => (
        <div key={name} className="host-menu-wrap">
          <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={open === name}
            onPointerDown={() => {
              const active = document.activeElement;
              pointerTarget.current = name === 'Edit'
                ? captureEditTarget(active && !root.current?.contains(active) ? active : content.current)
                : undefined;
            }}
            onClick={(event) => show(name, event.currentTarget, event.detail > 0)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' && open !== name) {
                event.preventDefault();
                show(name, event.currentTarget);
              }
            }}>
            {name}
          </button>
          {open === name && <div ref={panel} className="host-menu" role="menu" aria-label={name}>
            {items.map((item) => (
              <button key={item.label} type="button" role="menuitem"
                disabled={!!item.edit && (!target.current || !canEdit(item.edit, target.current))}
                onClick={() => void run(item)}>
                <span>{item.label}</span>
                {item.shortcut && <em>{menuShortcut(item.shortcut)}</em>}
              </button>
            ))}
          </div>}
        </div>
      ))}
      {notice && <p className="host-menu-notice" role="status">{notice}</p>}
    </div>
  );
}
