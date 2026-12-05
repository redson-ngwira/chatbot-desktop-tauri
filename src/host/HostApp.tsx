import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ChatApp, EphemeralChat, onFolderRequest, publishFolderResult } from '@workspace/chat-ui';
import CodeWorkspace from '../code/CodeWorkspace';
import CodeWorkspaceNext from '../code-next/CodeWorkspaceNext';
import { callAPI } from '../runtime';
import MenuBar, { type HostSurface, type NativeAction } from './MenuBar';
import './styles.css';

export default function HostApp() {
  const [surface, setSurface] = useState<HostSurface>('chat');
  const [codeVisited, setCodeVisited] = useState(false);
  const [temporaryChat, setTemporaryChat] = useState(0);
  const [model, setModel] = useState('');
  // Rewrite preview flag: new src/code-next workspace only when explicitly enabled.
  const [codeNext] = useState(() => {
    try {
      return globalThis.localStorage?.getItem('redchats:code-next') === '1';
    } catch {
      return false;
    }
  });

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

  const openSurface = useCallback((next: HostSurface) => {
    if (next === 'code') setCodeVisited(true);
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
          <ChatApp visible={surface === 'chat'} />
        </div>
        {surface === 'temporary' && <EphemeralChat key={temporaryChat} mode="temporary" model={model} />}
        {codeVisited && (
          <div className="host-code-surface" hidden={surface !== 'code'}>
            {codeNext ? (
              <CodeWorkspaceNext visible={surface === 'code'} onChat={() => openSurface('chat')} />
            ) : (
              <CodeWorkspace visible={surface === 'code'} onChat={() => openSurface('chat')} />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
