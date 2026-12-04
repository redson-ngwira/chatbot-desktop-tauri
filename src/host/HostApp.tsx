import { lazy, Suspense, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ChatApp, EphemeralChat, onFolderRequest, publishFolderResult } from '@workspace/chat-ui';
import MenuBar, { type HostSurface, type NativeAction } from './MenuBar';
import './styles.css';

const CodeWorkspace = lazy(() => import('../code/CodeWorkspace'));

export default function HostApp() {
  const [surface, setSurface] = useState<HostSurface>('chat');
  const [codeVisited, setCodeVisited] = useState(false);
  const [model, setModel] = useState('');

  useEffect(
    () =>
      onFolderRequest((requestId) => {
        void invoke<string | null>('pick_folder')
          .then((path) => publishFolderResult({ requestId, path: path ?? '' }))
          .catch(() => publishFolderResult({ requestId, path: '' }));
      }),
    [],
  );

  function openSurface(next: HostSurface) {
    if (next === 'code') setCodeVisited(true);
    setSurface(next);
  }

  async function onNative(action: NativeAction) {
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
  }

  return (
    <div className="host">
      <MenuBar onSurface={openSurface} onNative={(action) => void onNative(action)} />
      <nav className="host-surfaces" aria-label="Redchats workspace">
        <button
          type="button"
          aria-current={surface === 'chat' ? 'page' : undefined}
          onClick={() => openSurface('chat')}
        >
          Chat and Work
        </button>
        <button
          type="button"
          aria-current={surface === 'code' ? 'page' : undefined}
          onClick={() => openSurface('code')}
        >
          Code
        </button>
        {surface === 'temporary' && <span>Temporary chat</span>}
      </nav>
      <main className="host-content">
        <div className="host-chat-surface" hidden={surface !== 'chat'}>
          <ChatApp visible={surface === 'chat'} onModelChange={setModel} />
        </div>
        {surface === 'temporary' && <EphemeralChat mode="temporary" model={model} canSend={navigator.onLine} onClose={() => openSurface('chat')} />}
        {codeVisited && (
          <div className="host-code-surface" hidden={surface !== 'code'}>
            <Suspense fallback={<p className="host-loading-surface" role="status">Opening Code…</p>}>
              <CodeWorkspace visible={surface === 'code'} onChat={() => openSurface('chat')} />
            </Suspense>
          </div>
        )}
      </main>
    </div>
  );
}
