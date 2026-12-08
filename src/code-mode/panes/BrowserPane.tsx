import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft, ArrowRight, Box, ChevronDown, Globe, MoreHorizontal,
  MousePointer2, MousePointerClick, PanelRight, RotateCw, Search, Smartphone, X,
} from 'lucide-react';
import {
  ANNOTATE_BLOCKS, RECENTS, addAnnotation, filterRecents, searchUrlFor, urlFromQuery,
} from './browserModel.ts';
import { agentBrowserNavigate, agentBrowserScreenshot } from '../bridge/ports/browser.ts';
import { useLivePreview } from './browserPreview.ts';
import type { AnnotateBlock, BrowserAnnotation, FitMode } from './browserModel.ts';
import { AnnotatePrompt, BlockSkeleton, DeviceBar } from './browserBlocks.tsx';
import './panes.css';
import './browser.css';

export interface BrowserPaneProps {
  /** Optional starting address/query; landing state when omitted. */
  initialUrl?: string;
}

type OpenMenu = 'overflow' | 'device' | 'fit' | null;
interface Submitted { q: string; url: string }
interface ShotState { text: string; dataUrl?: string; error?: boolean }

const NAV_BUTTONS = [
  { label: 'Back', Icon: ArrowLeft, title: "Back isn't available in this preview" },
  { label: 'Forward', Icon: ArrowRight, title: "Forward isn't available in this preview" },
];

/**
 * Browser pane (Cursor 01_18_16 landing, 01_18_41 loaded, 01_18_52 annotate,
 * 01_19_37 device bar, 01_19_42 X-ray, 01_19_46 Rulers, 01_19_58 overflow).
 * Local preview state only: submit shows a not-wired tile; blocks are
 * skeletons. The DevTools Elements dock (01_19_51) is not faked — the panel
 * button stays honestly disabled instead of showing a fake DOM tree.
 */
export function BrowserPane({ initialUrl }: BrowserPaneProps) {
  const [query, setQuery] = useState(initialUrl ?? '');
  const [submitted, setSubmitted] = useState<Submitted | null>(() =>
    initialUrl?.trim() ? { q: initialUrl.trim(), url: searchUrlFor(initialUrl) } : null);
  const [recents, setRecents] = useState(RECENTS);
  const [annotate, setAnnotate] = useState(false); const [deviceMode, setDeviceMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [promptText, setPromptText] = useState('');
  const [annotations, setAnnotations] = useState<BrowserAnnotation[]>([]);
  const [sentCounts, setSentCounts] = useState<Record<string, number>>({});
  const [batchOn, setBatchOn] = useState(true);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [fitMode, setFitMode] = useState<FitMode>('Fit'); const [xray, setXray] = useState(false);
  const [rulers, setRulers] = useState(false); const [capturing, setCapturing] = useState(false);
  const [shot, setShot] = useState<ShotState | null>(null);
  const preview = useLivePreview();
  const overflowRef = useRef<HTMLDivElement>(null);
  const deviceRef = useRef<HTMLDivElement>(null);
  const fitRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const refs = { overflow: overflowRef, device: deviceRef, fit: fitRef };
    const onDown = (e: MouseEvent) => { if (!refs[openMenu].current?.contains(e.target as Node)) setOpenMenu(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenMenu(null); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [openMenu]);

  const toggleMenu = (menu: Exclude<OpenMenu, null>) => setOpenMenu((cur) => (cur === menu ? null : menu));
  const submitValue = (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    const url = searchUrlFor(q);
    setSubmitted({ q, url }); preview.launch(url);
    setAnnotate(false);
    setSelectedId(null); setShot(null);
    setOpenMenu(null);
  };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); submitValue(query); };
  const resetLanding = () => {
    setQuery(''); setSubmitted(null); setAnnotate(false); setDeviceMode(false); setSelectedId(null);
    setPromptText(''); setAnnotations([]); setSentCounts({}); setShot(null); setOpenMenu(null); preview.close();
  };
  const clearLocalNotes = () => { setAnnotations([]); setSelectedId(null); setPromptText(''); setOpenMenu(null); };
  const clearHistory = () => { setRecents([]); resetLanding(); };
  const copyUrl = () => {
    const text = submitted?.url || query.trim();
    if (text) navigator.clipboard?.writeText(text).catch(() => undefined);
    setOpenMenu(null);
  };
  // Host-browser capture: navigate then screenshot. deviceMode is a
  // boolean with no host device name, so no deviceName is passed.
  const captureScreenshot = async () => {
    const url = urlFromQuery(query, submitted?.url ?? null); setOpenMenu(null);
    if (!url) { setShot({ text: 'Enter a URL first', error: true }); return; }
    setCapturing(true); setShot(null);
    try {
      await agentBrowserNavigate({ url });
      const r = await agentBrowserScreenshot({});
      setShot({ text: `Screenshot ${r.width}×${r.height} captured (${r.byteLen} bytes)`, dataUrl: `data:image/png;base64,${r.pngBase64}` });
    } catch (e) { setShot({ text: e instanceof Error ? e.message : String(e), error: true }); } finally { setCapturing(false); }
  };
  const submitAnnotation = (block: AnnotateBlock) => {
    const next = addAnnotation(annotations, block.label, promptText);
    if (next !== annotations) { setAnnotations(next); setPromptText(''); setSelectedId(null); }
  };
  const selectBlock = (block: AnnotateBlock) => { setSelectedId(block.id); setPromptText(''); };
  const badgeCount = (block: AnnotateBlock) =>
    (sentCounts[block.label] ?? 0) + annotations.filter((a) => a.label === block.label).length;
  const sendAnnotations = () => {
    if (annotations.length === 0) return;
    setSentCounts((prev) => { const next = { ...prev }; for (const note of annotations) next[note.label] = (next[note.label] ?? 0) + 1; return next; });
    setAnnotations([]); setSelectedId(null); setPromptText('');
  };
  const visibleRecents = filterRecents(query, recents);
  const menuItem = (key: string, label: string, onClick?: () => void, disabled = false, title?: string, shortcut?: string) => (
    <button key={key} type="button" role="menuitem" className="brw-menu-item" disabled={disabled} title={title} onClick={onClick}>
      {label}{shortcut ? <span className="brw-menu-shortcut">{shortcut}</span> : null}
    </button>
  );
  const deviceToggle = (
    <button type="button" className={`rp-icon-btn brw-icon-toggle${deviceMode ? ' is-on' : ''}`} aria-pressed={deviceMode} aria-label="Responsive Design Mode" title="Responsive Design Mode" onClick={() => { setDeviceMode((v) => !v); setOpenMenu(null); }}>
      <Smartphone aria-hidden />
    </button>
  );
  const panelToggle = (
    <button type="button" className="rp-icon-btn" aria-label="Toggle DevTools panel" title="DevTools panel isn't available in this preview" disabled><PanelRight aria-hidden /></button>);
  const overflowMenu = (
    <div className="brw-menu-wrap" ref={overflowRef}>
      <button type="button" className="rp-icon-btn" aria-label="Browser options" aria-haspopup="menu" aria-expanded={openMenu === 'overflow'} onClick={() => toggleMenu('overflow')}>
        <MoreHorizontal aria-hidden />
      </button>
      {openMenu === 'overflow' && (
        <div className="brw-menu" role="menu" aria-label="Browser options">
          {menuItem('Copy URL', 'Copy URL', copyUrl)}
          <div className="brw-menu-divider" role="separator" />
          {menuItem('Capture Screenshot', capturing ? 'Capturing…' : 'Capture Screenshot', captureScreenshot, capturing)}
          {menuItem('Hard Reload', 'Hard Reload', resetLanding, false, undefined, 'Ctrl+Shift+R')}
          <div className="brw-menu-divider" role="separator" />
          {menuItem('Clear Browsing History', 'Clear Browsing History', clearHistory)}
          {menuItem('Clear Cookies', 'Clear Cookies', clearLocalNotes)}
          {menuItem('Clear Cache', 'Clear Cache', clearLocalNotes)}
        </div>
      )}
    </div>
  );

  return (
    <div className="rp brw-root" aria-label="Browser preview">
      {annotate ? (
        <div className="brw-info-bar">
          <button type="button" className="rp-icon-btn brw-info-bar-close" aria-label="Exit Annotate" title="Exit Annotate" onClick={() => { setAnnotate(false); setSelectedId(null); }}>
            <X aria-hidden />
          </button>
          {selectedId ? (
            <span>
              Hold <strong>Space</strong> to use page · <strong>Esc</strong> to cancel
            </span>
          ) : (
            <span><strong>Click</strong> or <strong>drag</strong> to select · Hold <strong>Space</strong> to use page · ↕ to adjust</span>
          )}
          <span className="brw-device-spacer" />
          {annotations.length > 0 ? (
            <span className="brw-send-wrap">
              <button type="button" className="brw-send-btn" title="Send design annotations to agent" onClick={sendAnnotations}>
                <span className="brw-send-count">{annotations.length}</span> Send
              </button>
              <button type="button" className="brw-send-chev"
                aria-label="Send options" title="Send options aren't available in this preview" disabled>
                <ChevronDown size={13} aria-hidden />
              </button>
            </span>
          ) : null}
          {deviceToggle}
          {panelToggle}
          {overflowMenu}
        </div>
      ) : (
        <div className="rp-browser-bar brw-header">
          {NAV_BUTTONS.map(({ label, Icon, title }) => (
            <button key={label} type="button" className="rp-icon-btn" aria-label={label} disabled={!preview.live} title={preview.live ? label : title}
              onClick={() => void preview.control({ kind: label === 'Back' ? 'back' : 'forward' })}><Icon aria-hidden /></button>
          ))}
          <button type="button" className="rp-icon-btn" aria-label="Reload" disabled={!preview.live} title={preview.live ? 'Reload' : "Reload isn't available in this preview"} onClick={() => void preview.control({ kind: 'reload' })}><RotateCw aria-hidden /></button>
          <form className="rp-url-pill" role="search" onSubmit={onSubmit}>
            <input className="rp-url-input" value={query} placeholder="Search or enter URL" onChange={(e) => setQuery(e.target.value)} aria-label="Search or enter URL" autoComplete="off" spellCheck={false} />
          </form>
          {submitted ? (
            <>
              <button type="button" className={`brw-annotate-btn${annotate ? ' is-active' : ''}`} aria-pressed={annotate} onClick={() => { setAnnotate((v) => !v); setOpenMenu(null); }}>
                <MousePointerClick aria-hidden /> Annotate
              </button>
              {deviceToggle}
              {panelToggle}
            </>
          ) : null}
          {overflowMenu}
        </div>
      )}

      {deviceMode && (
        <DeviceBar
          fitMode={fitMode}
          onFitMode={setFitMode}
          xray={xray}
          onXray={() => setXray((v) => !v)}
          rulers={rulers}
          onRulers={() => setRulers((v) => !v)}
          openMenu={openMenu === 'device' || openMenu === 'fit' ? openMenu : null}
          onToggleMenu={(menu) => toggleMenu(menu)}
          onCloseMenus={() => setOpenMenu(null)}
          deviceRef={deviceRef}
          fitRef={fitRef}
        />
      )}

      {(capturing || shot) && <div className={`brw-shot-status${shot?.error ? ' is-error' : ''}`} role={shot?.error ? 'alert' : 'status'}>{capturing ? 'Capturing…' : shot?.text}</div>}
      {annotate ? (
        <div className={`brw-stage${rulers ? ' is-rulers' : ''}${xray ? ' is-xray' : ''}`}>
          <div className={`brw-page${deviceMode && fitMode === 'Fit' ? ' is-fit' : ' is-full'}`}>
            {ANNOTATE_BLOCKS.map((block) => {
              const selected = selectedId === block.id;
              return (
                <div key={block.id} className={`brw-block${selected ? ' is-selected' : ''}`}
                  aria-label={block.label} tabIndex={0}
                  onClick={() => selectBlock(block)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectBlock(block); }
                  }}>
                  <span className="brw-block-label">{block.label}</span>
                  {badgeCount(block) > 0 ? (
                    <span className="brw-block-badge" aria-label={`${badgeCount(block)} annotations`}>
                      {badgeCount(block)}
                    </span>
                  ) : null}
                  <BlockSkeleton kind={block.kind} />
                  {selected && (
                    <AnnotatePrompt
                      tag={block.label.split(' ')[0]}
                      text={promptText}
                      onText={setPromptText}
                      batchOn={batchOn}
                      onToggleBatch={() => setBatchOn((v) => !v)}
                      onSubmit={() => submitAnnotation(block)}
                    />
                  )}
                </div>
              );
            })}
            {annotations.length > 0 && (
              <div className="brw-annotations" aria-label="Annotations">
                {annotations.map((note, i) => (
                  <span key={`${note.label}-${i}`} className="brw-annotation-chip">
                    <MousePointer2 aria-hidden /> <strong>{note.label}</strong> {note.text}</span>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : submitted ? (
        <div className="brw-results">
          {shot?.dataUrl ? <img className="brw-shot-img" alt="Browser screenshot" src={shot.dataUrl} /> : <div className="brw-globe-tile"><Globe aria-hidden /></div>}
          <div className="brw-results-query">{submitted.q}</div>
          {preview.state ? (
            <div className="brw-results-note" role={preview.state.error ? 'alert' : undefined}>{preview.state.text}</div>
          ) : (
            <div className="brw-results-note">{"Live web preview isn't wired in this preview."}</div>
          )}
          {preview.live ? (
            <div className="brw-preview-controls">
              <button type="button" onClick={() => void preview.inspect()}>Inspect</button>
              <button type="button" onClick={() => preview.close()}>Close preview</button>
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
                <div className="brw-recents-label">{query.trim() ? 'Results' : 'Recents'}</div>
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
