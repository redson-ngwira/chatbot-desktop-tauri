import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ChatApp, EphemeralChat, onFolderRequest, publishFolderResult } from '@workspace/chat-ui';
import CodeWorkspace from '../code/CodeWorkspace';
import { callAPI } from '../runtime';
import MenuBar, { type HostSurface, type NativeAction } from './MenuBar';
import './styles.css';

export default function HostApp() {
  const [surface, setSurface] = useState<HostSurface>('chat');
  const [model, setModel] = useState('');

  useEffect(() => {
    void callAPI<{ models?: string[] }>('/session')
      .then((session) => setModel(session.models?.[0] ?? ''))
      .catch(() => undefined);
  }, []);

  useEffect(
    () =>
      onFolderRequest((requestId) => {
        void invoke<string | null>('pick_folder')
          .then((path) => publishFolderResult({ requestId, path: path ?? '' }))
          .catch(() => publishFolderResult({ requestId, path: '' }));
      }),
    [],
  );

  async function onNative(action: NativeAction) {
    if (action === 'fullscreen') {
      const window = getCurrentWindow();
      await window.setFullscreen(!(await window.isFullscreen()));
      return;
    }
    const root = document.documentElement;
    const current = Number.parseFloat(root.style.zoom || '1');
    const next =
      action === 'zoom-reset' ? 1 : action === 'zoom-in' ? current + 0.1 : Math.max(0.6, current - 0.1);
    root.style.zoom = String(Number(next.toFixed(2)));
  }

  return (
    <div className="host">
      <MenuBar onSurface={setSurface} onNative={(action) => void onNative(action)} />
      {surface !== 'chat' && (
        <header className="host-header">
          <button onClick={() => setSurface('chat')}>← Chat</button>
          <strong>{surface === 'code' ? 'Code' : 'Temporary chat'}</strong>
        </header>
      )}
      <main className="host-content">
        {surface === 'chat' ? (
          <ChatApp />
        ) : surface === 'temporary' ? (
          <EphemeralChat mode="temporary" model={model} />
        ) : (
          <CodeWorkspace onBack={() => setSurface('chat')} />
        )}
      </main>
    </div>
  );
}
