import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ChatApp, EphemeralChat, onFolderRequest, publishFolderResult } from '@workspace/chat-ui';
import MenuBar, { type HostSurface, type NativeAction } from './MenuBar';
import { bindingTable } from './menuItems';
import {
  bindingContextForTarget, decideDispatch, detectPrimary, isTextFieldTarget,
} from '../code-mode/shell/keymap.ts';
import { subscribeDiagnostics } from '../runtime/diagnostics.ts';

// 15b (K4/K5/K6): HostApp owns the Code-row partition of the one binding
// table. MenuBar's named listener owns host-menu rows; this named listener
// (registered on mount, removed on unmount) owns dispatch:'15b' rows and
// fires only while the Code surface is active — the pure decision in
// keymap.ts gates surface+context before anything executes.
const codeBindingRows = bindingTable.filter((row) => row.dispatch === '15b');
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

  const surfaceRef = useRef(surface);
  surfaceRef.current = surface;

  // Code-row execution seam. Consumers mount with CodeModeRoot at the F21
  // live mount of this file: palette/quick-open via CommandPaletteHost
  // props, pane.tab.N via SurfaceHost.onActiveChange, transcript.expand-all
  // via Timeline's expandAll/onExpandAllChange, composer.mode-cycle via
  // ModeModelControls' onSelectMode, model.cycle via host catalogue cycling
  // into onSelectModel. composer.steer/history-search are already executed
  // by the conversation textarea handler (it preventDefaults first, so the
  // pure decision below never double-fires). Until F21 mounts the Code
  // surface here, `surface` can never be 'code' in HostApp, so no action
  // reaches this seam from the live host — the listener + pure decision
  // are the shipped 15b half; wiring them to consumers is the F21 leftover.
  const handleCodeAction = useCallback((actionId: string): void => {
    void actionId;
  }, []);

  useEffect(() => {
    const onCodeBindingKeyDown = (event: KeyboardEvent) => {
      const activeSurface = surfaceRef.current;
      if (activeSurface !== 'code') return;
      const target = event.target instanceof Element ? event.target : null;
      const decision = decideDispatch(event, {
        surface: activeSurface,
        context: bindingContextForTarget(target, activeSurface),
        inTextField: isTextFieldTarget(target),
      }, {
        primary: detectPrimary(typeof navigator === 'undefined' ? undefined : navigator.platform),
        rows: codeBindingRows,
      });
      if (decision === null) return;
      event.preventDefault();
      handleCodeAction(decision.actionId);
    };
    window.addEventListener('keydown', onCodeBindingKeyDown);
    return () => window.removeEventListener('keydown', onCodeBindingKeyDown);
  }, [handleCodeAction]);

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
