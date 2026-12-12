import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft, ArrowRight, Box, Globe, MoreHorizontal,
  MousePointerClick, RotateCw, ScanEye, Search, Smartphone, X,
} from 'lucide-react';
import {
  RECENTS, addAnnotation, annotationMessages, clearStoredRecents,
  filterRecents, loadStoredRecents, searchUrlFor,
  storeRecents, urlFromQuery, withRecent,
} from './browserModel.ts';
import { agentBrowserNavigate, agentBrowserScreenshot } from '../bridge/ports/browser.ts';
import type { DevPreview } from '../bridge/ports/devPreview.ts';
import { isTauriAvailable, useLivePreview } from './browserPreview.ts';
import { usePaneBounds } from './usePaneBounds.ts';
import { useBrowserMenus } from './browserMenus.ts';
import type { BrowserAnnotation, FitMode, RecentPage } from './browserModel.ts';
import { AnnotatePrompt, DeviceBar } from './browserBlocks.tsx';
import { pickLabel, useLiveAnnotation } from './useLiveAnnotation.ts';
import './panes.css';
import './browser.css';
import './browserExtra.css';

export interface BrowserPaneProps {
  /** Optional starting address/query; landing state when omitted. */
  initialUrl?: string;
  onAddressChange?: (url: string | null) => void;
  conversation?: string | null;
  devPreview?: DevPreview;
  onStopDevPreview?: (preview: DevPreview) => Promise<void>;
  /**
   * Delivers composed annotate notes to the agent (host-wired in
   * PanesHost via a real session send). Absent: Send stays disabled.
   */
  onSendAnnotations?: (text: string) => Promise<void>;
  /** Live page title (tab strip label), when the host wants it. */
  onTitle?: (title: string) => void;
}
interface Submitted { q: string; url: string }
interface ShotState { text: string; dataUrl?: string; error?: boolean; width?: number; height?: number; url?: string }

const NAV_LABELS = ['Back', 'Forward'] as const;

function isLocalPreview(address: string): boolean {
  try {
    const { protocol, hostname } = new URL(address);
    return (protocol === 'http:' || protocol === 'https:') &&
      ['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '[::]'].includes(hostname);
  } catch {
    return false;
  }
}

/**
 * Browser pane: a real embedded browser. The page renders in a native
 * child webview positioned exactly over the stage div (bounds emitted on
 * mount/resize/tab change); this React tree is only the chrome around it.
 * Typing a query/URL + Enter loads it inline. Annotate listens for a user-selected element in the live preview. Recents persist in localStorage; DevTools stays honestly
 * disabled (no devtools feature in this build).
 */
export function BrowserPane({ initialUrl: initialAddress, onAddressChange, conversation, devPreview, onStopDevPreview, onSendAnnotations, onTitle }: BrowserPaneProps) {
  const [initialUrl] = useState(initialAddress);
  const [query, setQuery] = useState(initialUrl ?? '');
  const [submitted, setSubmitted] = useState<Submitted | null>(() =>
    initialUrl?.trim() ? { q: initialUrl.trim(), url: searchUrlFor(initialUrl) } : null);
  const [recents, setRecents] = useState<RecentPage[]>(() =>
    isTauriAvailable() ? loadStoredRecents() : RECENTS);
  const [annotate, setAnnotate] = useState(false); const [deviceMode, setDeviceMode] = useState(false);
  const [promptText, setPromptText] = useState('');
  const [annotations, setAnnotations] = useState<BrowserAnnotation[]>([]);
  const [batchOn, setBatchOn] = useState(true);
  const [sendingNotes, setSendingNotes] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [addressFocused, setAddressFocused] = useState(false);
  const { openMenu, setOpenMenu, overflowRef, deviceRef, fitRef, toggleMenu } = useBrowserMenus();
  const [fitMode, setFitMode] = useState<FitMode>('Fit'); const [xray, setXray] = useState(false);
  const [rulers, setRulers] = useState(false); const [capturing, setCapturing] = useState(false);
  const [shot, setShot] = useState<ShotState | null>(null);
  const captureId = useRef(0);
  const preview = useLivePreview();
  const launchPreview = preview.launch;
  useEffect(() => {
    if (initialUrl?.trim()) launchPreview(searchUrlFor(initialUrl));
  }, [initialUrl, launchPreview]);
  const nav = preview.nav;
  useEffect(() => { if (nav.title) onTitle?.(nav.title); }, [nav.title, onTitle]);
  const attached = useRef<string | null>(null);
  const declinedServer = useRef<string | null>(null);
  const [serverError, setServerError] = useState<string>();
  const [stopping, setStopping] = useState(false);
  const attachServer = useRef(preview.attachServer);
  attachServer.current = preview.attachServer;
  useEffect(() => {
    if (!devPreview || !nav.loaded || !nav.url || declinedServer.current === devPreview.id ||
        preview.status?.inspectionConversation === devPreview.sessionId) return;
    if (new URL(nav.url).origin !== new URL(devPreview.url).origin) return;
    const key = devPreview.id;
    if (attached.current === key) return;
    attached.current = key;
    void attachServer.current(devPreview).catch((error: unknown) => setServerError(String(error)));
  }, [devPreview, nav.loaded, nav.url, preview.status?.inspectionConversation]);
  const stopServer = async () => {
    if (!devPreview || !onStopDevPreview) return;
    setStopping(true);
    setServerError(undefined);
    try {
      await onStopDevPreview(devPreview);
      if (initialUrl === devPreview.url) closePreview();
    } catch (error) {
      setServerError(String(error));
    } finally {
      setStopping(false);
    }
  };
  const [settingInspection, setSettingInspection] = useState(false);
  const inspectionAllowed = Boolean(conversation && preview.status?.inspectionConversation === conversation);
  const toggleInspection = async () => {
    if (!conversation) return;
    if (inspectionAllowed && devPreview) declinedServer.current = devPreview.id;
    setSettingInspection(true);
    try {
      await preview.allowAgentInspection(conversation, !inspectionAllowed);
    } finally {
      setSettingInspection(false);
    }
  };
  const annotation = useLiveAnnotation(annotate && nav.loaded, nav.url);
  const stageRef = usePaneBounds(
    preview.setBounds, submitted != null, deviceMode ? fitMode : 'Fit');

  // Address bar mirrors the live URL whenever it isn't being edited.
  useEffect(() => {
    if (!addressFocused && nav.url) setQuery(nav.url);
    if (nav.loaded && nav.url) onAddressChange?.(nav.url);
  }, [nav.url, nav.loaded, addressFocused, onAddressChange]);

  const submitValue = (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    ++captureId.current;
    setCapturing(false);
    const url = searchUrlFor(q);
    const nextRecents = withRecent(recents, { title: q, url });
    setRecents(nextRecents); storeRecents(nextRecents);
    setSubmitted({ q, url });
    if (preview.live) void preview.control({ kind: 'navigate', address: url });
    else preview.launch(url);
    setAnnotate(false); setShot(null); setOpenMenu(null);
  };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); submitValue(query); };
  const resetLanding = () => {
    ++captureId.current;
    setCapturing(false);
    setQuery(''); setSubmitted(null); setAnnotate(false); setDeviceMode(false);
    setPromptText(''); setAnnotations([]); setShot(null); setOpenMenu(null); onAddressChange?.(null); preview.close();
  };
  const clearHistory = () => { setRecents([]); clearStoredRecents(); resetLanding(); };
  const closePreview = () => {
    ++captureId.current;
    setCapturing(false);
    onAddressChange?.(null); preview.close(); setSubmitted(null); setAnnotate(false); setOpenMenu(null);
  };
  const copyUrl = () => {
    const text = nav.url || submitted?.url || query.trim();
    if (text) navigator.clipboard?.writeText(text).catch(() => undefined);
    setOpenMenu(null);
  };
  // Host capture: navigate then screenshot (no device name: boolean only).
  const captureScreenshot = async () => {
    const url = urlFromQuery(query, nav.url || submitted?.url || null); setOpenMenu(null);
    const id = ++captureId.current;
    if (!url) { setShot({ text: 'Enter a URL first', error: true }); return; }
    setCapturing(true); setShot(null);
    try {
      await agentBrowserNavigate({ url });
      if (id !== captureId.current) return;
      const r = await agentBrowserScreenshot({});
      if (id !== captureId.current) return;
      setShot({ text: `Screenshot ${r.width}×${r.height} captured (${r.byteLen} bytes)`, dataUrl: `data:image/png;base64,${r.pngBase64}`, width: r.width, height: r.height, url });
    } catch (e) {
      if (id === captureId.current) setShot({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      if (id === captureId.current) setCapturing(false);
    }
  };
  const enterAnnotate = () => {
    setAnnotate(true); setOpenMenu(null);
  };
  const submitAnnotation = () => {
    const target = annotation.pick;
    if (!target) return;
    const next = addAnnotation(annotations, target.role || target.tag, promptText, {
      tag: target.tag, selector: target.selector, elementText: target.text,
    });
    if (next !== annotations) {
      const note = next.at(-1);
      if (note) setAnnotations([...next.slice(0, -1), { ...note, sourceUrl: nav.url ?? undefined }]);
      setPromptText('');
      annotation.clear();
    }
  };
  const sendAnnotations = async () => {
    if (annotations.length === 0 || !onSendAnnotations || sendingNotes) return;
    setSendingNotes(true);
    setSendError(null);
    try {
      // Batch OFF = one message per note (each its own turn); batch ON
      // = the single numbered message. Never join them into one send.
      for (const message of annotationMessages(annotations, {}, batchOn)) {
        await onSendAnnotations(message);
      }
      setAnnotations((current) => current.filter((note) => !annotations.includes(note)));
    } catch {
      setSendError('Could not send browser feedback. Your notes are still here.');
    } finally {
      setSendingNotes(false);
    }
  };
  const toggleXray = () => {
    const next = !xray; setXray(next);
    void preview.control({ kind: 'xray', on: next });
  };
  const toggleRulers = () => {
    const next = !rulers; setRulers(next);
    void preview.control({ kind: 'rulers', on: next });
  };
  const visibleRecents = filterRecents(query, recents);
  const menuItem = (key: string, label: string, onClick?: () => void, disabled = false, shortcut?: string) => (
    <button key={key} type="button" role="menuitem" className="brw-menu-item" disabled={disabled} onClick={onClick}>
      {label}{shortcut ? <span className="brw-menu-shortcut">{shortcut}</span> : null}
    </button>
  );
  const deviceToggle = (
    <button type="button" className={`rp-icon-btn brw-icon-toggle${deviceMode ? ' is-on' : ''}`} aria-pressed={deviceMode} aria-label="Responsive Design Mode" title="Responsive Design Mode" onClick={() => { setDeviceMode((v) => !v); setOpenMenu(null); }}>
      <Smartphone aria-hidden />
    </button>
  );
  // No DevTools toggle: this build has no devtools feature, so the
  // button was removed rather than left disabled.
  const overflowMenu = (
    <div className="brw-menu-wrap" ref={overflowRef}>
      <button type="button" className="rp-icon-btn" aria-label="Browser options" aria-haspopup="menu" aria-expanded={openMenu === 'overflow'} onClick={() => toggleMenu('overflow')}>
        <MoreHorizontal aria-hidden />
      </button>
      {openMenu === 'overflow' && (
        <div className="brw-menu" role="menu" aria-label="Browser options">
          {menuItem('Copy URL', 'Copy URL', copyUrl)}
          <div className="brw-menu-divider" role="separator" />
          {menuItem('Capture Screenshot', capturing ? 'Capturing…' : 'Capture Screenshot', () => void captureScreenshot(), capturing)}
          {menuItem('Hard Reload', 'Hard Reload', () => { void preview.control({ kind: 'reload' }); setOpenMenu(null); }, !nav.loaded, 'Ctrl+Shift+R')}
          {menuItem('Inspect Page', 'Inspect Page', () => { void preview.inspect(); setOpenMenu(null); }, !preview.live)}
          {menuItem('Close Preview', 'Close Preview', closePreview, !preview.live)}
          <div className="brw-menu-divider" role="separator" />
          {menuItem('Clear Browsing History', 'Clear Browsing History', clearHistory)}
          {menuItem('Clear Cookies & Cache', 'Clear Cookies & Cache', () => { void preview.control({ kind: 'clearData' }); setOpenMenu(null); }, !preview.live)}
        </div>
      )}
    </div>
  );
  const statusLine = (capturing || shot || preview.state?.error) ? (
    <div className={`brw-shot-status${shot?.error || preview.state?.error ? ' is-error' : ''}`}
      role={shot?.error || preview.state?.error ? 'alert' : 'status'}>
      {capturing ? 'Capturing…' : (shot?.text ?? preview.state?.text)}
      {shot?.dataUrl ? <a href={shot.dataUrl} download="browser-screenshot.png">Download screenshot</a> : null}
    </div>
  ) : null;
  const deviceBar = deviceMode ? (
    <DeviceBar
      fitMode={fitMode}
      onFitMode={setFitMode}
      xray={xray}
      onXray={toggleXray}
      rulers={rulers}
      onRulers={toggleRulers}
      openMenu={openMenu === 'device' || openMenu === 'fit' ? openMenu : null}
      onToggleMenu={(menu) => toggleMenu(menu)}
      onCloseMenus={() => setOpenMenu(null)}
      deviceRef={deviceRef}
      fitRef={fitRef}
    />
  ) : null;

  return (
    <div className={`rp brw-root${annotate ? ' brw-root--annotating' : ''}`} aria-label="Browser preview">
      {annotate ? (
        <div className="brw-info-bar">
          <button type="button" className="rp-icon-btn brw-info-bar-close" aria-label="Exit Annotate" title="Exit Annotate" onClick={() => { setAnnotate(false); }}>
            <X aria-hidden />
          </button>
          <span>{annotation.pick
            ? 'Hold Space to use page · Esc to cancel'
            : 'Click or drag to select · Hold Space to use page · ↑↓ to adjust'}</span>
          <span className="brw-device-spacer" />
          {annotations.length > 0 ? (
            <span className="brw-send-wrap">
              <button type="button" className="brw-send-btn" disabled={!onSendAnnotations || sendingNotes}
                title={onSendAnnotations ? 'Send annotations to the agent' : 'No agent session is connected for sending'} onClick={() => void sendAnnotations()}>
                <span className="brw-send-count">{annotations.length}</span> {sendingNotes ? 'Sending…' : 'Send'}
              </button>
              {sendError ? <span role="alert">{sendError}</span> : null}
            </span>
          ) : null}
          {deviceToggle}
          {overflowMenu}
        </div>
      ) : (
        <div className="rp-browser-bar brw-header">
          {NAV_LABELS.map((label) => {
            const Icon = label === 'Back' ? ArrowLeft : ArrowRight;
            const enabled = label === 'Back' ? nav.canGoBack : nav.canGoForward;
            return (
              <button key={label} type="button" className="rp-icon-btn" aria-label={label}
                disabled={!enabled} title={enabled ? label : `${label} isn't available`}
                onClick={() => void preview.control({ kind: label === 'Back' ? 'back' : 'forward' })}><Icon aria-hidden /></button>
            );
          })}
          <button type="button" className="rp-icon-btn" aria-label="Reload" disabled={!nav.loaded}
            title="Reload"
            onClick={() => void preview.control({ kind: 'reload' })}>
            <RotateCw aria-hidden className={nav.loading ? 'brw-spin' : undefined} />
          </button>
          <form className="rp-url-pill" role="search" onSubmit={onSubmit}>
            <input className="rp-url-input" value={query} placeholder="Search or enter URL"
              onChange={(e) => setQuery(e.target.value)}
              onFocus={(e) => { setAddressFocused(true); e.currentTarget.select(); }}
              onBlur={() => setAddressFocused(false)}
              aria-label="Search or enter URL" autoComplete="off" spellCheck={false} />
          </form>
          {nav.title ? <span className="brw-page-title" title={nav.title}>{nav.title}</span> : null}
          {submitted ? (
            <>
              {!annotate && conversation && nav.loaded && nav.url && isLocalPreview(nav.url) ? (
                <button type="button" className={`rp-icon-btn brw-icon-toggle${inspectionAllowed ? ' is-on' : ''}`}
                  title={inspectionAllowed ? 'Stop Agent inspection' : 'Share this local preview for five minutes. Each action asks for approval.'}
                  aria-label={inspectionAllowed ? 'Stop Agent inspection' : 'Allow Agent inspection'}
                  aria-pressed={inspectionAllowed} disabled={settingInspection} onClick={() => void toggleInspection()}>
                  <ScanEye aria-hidden />
                </button>
              ) : null}
              <button type="button" className={`brw-annotate-btn${annotate ? ' is-active' : ''}`} aria-pressed={annotate} disabled={!nav.loaded} onClick={enterAnnotate}>
                <MousePointerClick aria-hidden /> Annotate
              </button>
              {deviceToggle}
            </>
          ) : null}
          {overflowMenu}
        </div>
      )}

      {deviceBar}
      {statusLine}
      {devPreview ? (
        <div className="brw-info-bar">
          <span>Development server</span>
          <button type="button" className="rp-btn" onClick={() => submitValue(devPreview.url)}>Open preview</button>
          <button type="button" className="rp-btn" disabled={stopping || !onStopDevPreview}
            onClick={() => void stopServer()}>{stopping ? 'Stopping…' : 'Stop server'}</button>
        </div>
      ) : null}
      {serverError ? <div className="brw-shot-status is-error" role="alert">{serverError}</div> : null}
      {annotation.error ? <div className="brw-shot-status is-error" role="alert">{annotation.error}</div> : null}
      {annotate && annotation.pick ? (
        <div className="brw-live-note">
          <AnnotatePrompt tag={pickLabel(annotation.pick)} tagTitle={annotation.pick.selector ?? annotation.pick.text}
            text={promptText} onText={setPromptText} batchOn={batchOn}
            onToggleBatch={() => setBatchOn((value) => !value)} onSubmit={submitAnnotation} />
        </div>
      ) : null}
      {submitted ? (
        <div className="brw-stage-native" ref={stageRef}>
          {!preview.live ? (
            <div className="brw-stage-placeholder">
              <div className="brw-globe-tile"><Globe aria-hidden /></div>
              <span>{preview.state?.error
                ? preview.state.text
                : 'The live page renders here inside the app window.'}</span>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="brw-landing">
          <div className="brw-landing-inner">
            <form className="brw-search-pill" role="search" onSubmit={onSubmit}>
              <Search aria-hidden />
              <input className="brw-search-input" value={query} placeholder="Search or enter URL…" onChange={(e) => setQuery(e.target.value)} aria-label="Search or enter URL" autoComplete="off" spellCheck={false} />
            </form>
            {(visibleRecents.length > 0 || query.trim() !== '') && (
              <>
                <div className="brw-recents-label">{query.trim() ? 'Results' : 'Recents'}{isTauriAvailable() ? '' : ' · Demo'}</div>
                {visibleRecents.map((recent) => (
                  <button key={recent.url} type="button" className="brw-recent-row"
                    onClick={() => { setQuery(recent.url); submitValue(recent.url); }}>
                    <Box aria-hidden /> <span>{recent.title}</span>
                    <span className="brw-recent-url">{recent.url}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
