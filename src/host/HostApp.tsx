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
import { request } from '../runtime/request.ts';
import { accountIdAfterChangedEvent, accountIdAfterSessionPayload } from '../code-mode/session/catalog/accountCatalog.ts';
import { CodeModeRoot } from '../code-mode/shell/CodeModeRoot.tsx';

// 15b (K4/K5/K6): HostApp owns the Code-row partition of the one binding
// table. MenuBar's named listener owns host-menu rows; this named listener
// (registered on mount, removed on unmount) owns dispatch:'15b' rows and
// fires only while the Code surface is active — the pure decision in
// keymap.ts gates surface+context before anything executes.
const codeBindingRows = bindingTable.filter((row) => row.dispatch === '15b');

// F21 live mount (S-17b): CodeModeRoot's store needs an account
// profile id. ChatApp owns account state internally and its props
// expose no user id; src/runtime/api.ts dispatches a detail-less
// `redchats:account-changed` event. The host-readable id source is
// therefore the `/api/session` payload (`user.id`, same Session
// shape chat-ui casts in EphemeralChat): captured below on mount
// and refreshed on account-changed (an id-bearing event detail,
// when one arrives, wins without a refetch). Until any account
// event/payload lands, preferences scope under this placeholder.
// Deliberately NOT the rejected desktop-local id (D-LOCAL=B).
const CODE_PROFILE = 'host-account';
import './styles.css';

export default function HostApp() {
  const [surface, setSurface] = useState<HostSurface>('chat');
  const [temporaryChat, setTemporaryChat] = useState(0);
  const [model, setModel] = useState('');
  const [codeVisited, setCodeVisited] = useState(false);
  const [codeAction, setCodeAction] = useState<{ actionId: string; sequence: number } | null>(null);
  const [codeOverrides, setCodeOverrides] = useState<Readonly<Record<string, string>>>({});
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [accountId, setAccountId] = useState<string | null>(null);
  // F21 live mount (S-17b): the 'code' surface mounts CodeModeRoot
  // (below) beside Chat, which stays mounted-but-hidden so drafts
  // and scroll survive the switch (S-04 at host level). The full
  // session conversation assembly (useTaskSession + Timeline +
  // ComposeBox slots) has no composed owner component yet, so the
  // root's fixture slots render — labelled as such — until that
  // assembly lands; no fake live session is claimed.

  useEffect(
    () =>
      onFolderRequest((requestId) => {
        void invoke<string | null>('pick_folder')
          .then((path) => publishFolderResult({ requestId, path: path ?? '' }))
          .catch(() => publishFolderResult({ requestId, path: '' }));
      }),
    [],
  );

  // Account-id capture (host seam only; announces/logs nothing): seed
  // from `/api/session`, then re-read on `redchats:account-changed`.
  // An event detail carrying an id wins immediately (pure reducer);
  // the detail-less event today falls through to the session re-read.
  useEffect(() => {
    let cancelled = false;
    const refresh = async (): Promise<void> => {
      try {
        const response = await request('/api/session');
        if (cancelled || !response.ok) return;
        const payload: unknown = await response.json().catch(() => null);
        if (!cancelled) setAccountId((prev) => accountIdAfterSessionPayload(prev, payload));
      } catch { /* keep current/placeholder silently */ }
    };
    void refresh();
    const onChanged = (event: Event): void => {
      const detail = (event as CustomEvent<unknown>).detail;
      setAccountId((prev) => accountIdAfterChangedEvent(prev, detail));
      if (accountIdAfterChangedEvent(null, detail) === null) void refresh();
    };
    window.addEventListener('redchats:account-changed', onChanged);
    return () => { cancelled = true; window.removeEventListener('redchats:account-changed', onChanged); };
  }, []);

  const surfaceRef = useRef(surface);
  surfaceRef.current = surface;

  // Code-row execution seam (F21 wired): handleCodeAction forwards
  // each decided action id to CodeModeRoot as a sequenced signal;
  // the root maps it (codeActionModel) onto its consumers — palette
  // onExecute and pane.tab.N via the shell store panel, expand-all
  // via the Timeline seam prop, mode/model cycle via the
  // ModeModelControls seam props. composer.steer/history-search are
  // already executed by the conversation textarea handler (it
  // preventDefaults first, so the pure decision below never
  // double-fires; the model maps them to an explicit no-op intent).
  const handleCodeAction = useCallback((actionId: string): void => {
    setCodeAction((prev) => ({ actionId, sequence: (prev?.sequence ?? 0) + 1 }));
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
        overrides: codeOverrides,
        primary: detectPrimary(typeof navigator === 'undefined' ? undefined : navigator.platform),
        rows: codeBindingRows,
      });
      if (decision === null) return;
      event.preventDefault();
      handleCodeAction(decision.actionId);
    };
    window.addEventListener('keydown', onCodeBindingKeyDown);
    return () => window.removeEventListener('keydown', onCodeBindingKeyDown);
  }, [handleCodeAction, codeOverrides]);

  // E3 runtime contract (Folder 14a): app-root diagnostics subscription.
  // Records are retained by the runtime ring; the E4 strip (14b) consumes
  // this subscription when it lands — no UI here.
  useEffect(() => subscribeDiagnostics(() => {}), []);

  const openSurface = useCallback((next: HostSurface) => {
    if (next === 'temporary') setTemporaryChat((value) => value + 1);
    if (next === 'code') setCodeVisited(true);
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
      <MenuBar surface={surface} onSurface={openSurface} onNative={onNative} keymapOverrides={codeOverrides} />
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
        {surface === 'temporary' && (
          <EphemeralChat
            key={temporaryChat}
            mode="temporary"
            model={model}
            canSend={navigator.onLine}
            onClose={() => openSurface('chat')}
          />
        )}
        {codeVisited ? (
          <div className="host-code-surface" hidden={surface !== 'code'}>
            <CodeModeRoot
              profile={accountId ?? CODE_PROFILE}
              accountId={accountId ?? CODE_PROFILE}
              codeAction={codeAction}
              onKeymapOverridesChange={(next) =>
                setCodeOverrides((prev) => (prev === next ? prev : next))}
              shortcutsOpen={shortcutsOpen}
              onShortcutsClose={() => setShortcutsOpen(false)}
              headerExtra={(
                <button type="button" className="cm-btn"
                  onClick={() => setShortcutsOpen((v) => !v)}>
                  Keyboard shortcuts
                </button>
              )}
            />
          </div>
        ) : null}
      </main>
    </div>
  );
}
