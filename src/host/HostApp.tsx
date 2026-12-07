import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ChatApp, EphemeralChat, onFolderRequest, publishFolderResult } from '@workspace/chat-ui';
import MenuBar, { type HostSurface, type NativeAction } from './MenuBar';
import { subscribeDiagnostics } from '../runtime/diagnostics.ts';
import './styles.css';

export default function HostApp() {
  const [surface, setSurface] = useState<HostSurface>('chat');
  const [temporaryChat, setTemporaryChat] = useState(0);
  const [model, setModel] = useState('');
  // Code mode was deleted wholesale (UI + Rust) on 2026-12-06 per user
  // order: it will be rebuilt from the researched specs in
  // docs/implementation/, starting with the Rust crates. Until then this
  // host mounts Chat/Work and Temporary chat only.

  useEffect(
    () =>
      onFolderRequest((requestId) => {
        void invoke<string | null>('pick_folder')
          .then((path) => publishFolderResult({ requestId, path: path ?? '' }))
          .catch(() => publishFolderResult({ requestId, path: '' }));
      }),
    [],
  );

  // E3 runtime contract (Folder 14a): app-root diagnostics subscription.
  // Records are retained by the runtime ring; the E4 strip (14b) consumes
  // this subscription when it lands — no UI here.
  useEffect(() => subscribeDiagnostics(() => {}), []);

  const openSurface = useCallback((next: HostSurface) => {
    if (next === 'temporary') setTemporaryChat((value) => value + 1);
    setSurface(next);
  }, []);

  const onNative = useCallback(async (action: NativeAction) => {
    if (action === 'fullscreen') {
      const window = getCurrentWindow();
      await window.setFullscreen(!(await window.isFullscreen()));
      return;
    }
    const root = document.documentElement;
    const current = Number.parseFloat(root.style.zoom || '1');
    const next =
      action === 'zoom-reset'
        ? 1
        : action === 'zoom-in'
          ? current + 0.1
          : Math.max(0.6, current - 0.1);
    root.style.zoom = String(Number(next.toFixed(2)));
  }, []);

  return (
    <div className="host">
      <MenuBar surface={surface} onSurface={openSurface} onNative={onNative} />
      <nav className="host-surfaces" aria-label="Redchats workspace">
        <button
          type="button"
          aria-current={surface === 'chat' ? 'page' : undefined}
          onClick={() => openSurface('chat')}
        >
          Chat and Work
        </button>
        {surface === 'temporary' && <span>Temporary chat</span>}
      </nav>
      <main className="host-content">
        <div className="host-chat-surface" hidden={surface !== 'chat'}>
          <ChatApp visible={surface === 'chat'} onModelChange={setModel} />
        </div>
        {surface === 'temporary' && (
          <EphemeralChat
            key={temporaryChat}
            mode="temporary"
            model={model}
            canSend={navigator.onLine}
            onClose={() => openSurface('chat')}
          />
        )}
      </main>
    </div>
  );
}
