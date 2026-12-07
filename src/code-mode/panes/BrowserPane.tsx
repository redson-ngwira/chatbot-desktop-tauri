import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft, ArrowRight, Box, Check, ChevronDown, Eye, Globe, MoreHorizontal,
  MousePointer2, MousePointerClick, RotateCw, Ruler, Search, Send, X,
} from 'lucide-react';
import {
  ANNOTATE_BLOCKS, DEVICE_DIMENSIONS, DEVICE_LABEL, FIT_OPTIONS, RECENTS,
  addAnnotation, filterRecents, searchUrlFor,
} from './browserModel.ts';
import type { AnnotateBlock, BrowserAnnotation, FitMode } from './browserModel.ts';
import './panes.css';
import './browser.css';

export interface BrowserPaneProps {
  /** Optional starting address/query; landing state when omitted. */
  initialUrl?: string;
}

type OpenMenu = 'overflow' | 'device' | 'fit' | null;
interface Submitted { q: string; url: string }

const NAV_BUTTONS = [
  { label: 'Back', Icon: ArrowLeft, title: "Back isn't available in this preview" },
  { label: 'Forward', Icon: ArrowRight, title: "Forward isn't available in this preview" },
];

const SKELETON_LINES: Record<AnnotateBlock['kind'], string[]> = {
  search: [],
  bar: ['brw-skel--w40', 'brw-skel--w55', 'brw-skel--w40'],
  result: ['brw-skel--w40', 'brw-skel--w85', 'brw-skel--w100', 'brw-skel--w55'],
  results: ['brw-skel--w55', 'brw-skel--w100', 'brw-skel--w85', 'brw-skel--w100', 'brw-skel--w70'],
  video: ['brw-skel--w85', 'brw-skel--w70', 'brw-skel--w40'],
};

/* Grey skeleton bars per block (no faked page content). */
function BlockSkeleton({ kind }: { kind: AnnotateBlock['kind'] }) {
  const lines = (cls: string[]) =>
    cls.map((c, i) => <span key={`${c}-${i}`} className={`brw-skel ${c}`} />);
  if (kind === 'search') return <span className="brw-skel brw-skel--search brw-skel--w100" />;
  if (kind === 'video') {
    return (
      <div className="brw-skel-row">
        <span className="brw-skel brw-skel--thumb" />
        <div className="brw-skel-grow">{lines(SKELETON_LINES.video)}</div>
      </div>
    );
  }
  if (kind === 'bar') return <div className="brw-skel-row">{lines(SKELETON_LINES.bar)}</div>;
  return <>{lines(SKELETON_LINES[kind])}</>;
}

/** Browser pane (Cursor 01_18_16/01_18_52/01_19_02/01_19_37/01_19_46).
 *  Local preview state only: submit shows a not-wired tile; blocks are skeletons. */
export function BrowserPane({ initialUrl }: BrowserPaneProps) {
  const [query, setQuery] = useState(initialUrl ?? '');
  const [submitted, setSubmitted] = useState<Submitted | null>(() =>
    initialUrl?.trim() ? { q: initialUrl.trim(), url: searchUrlFor(initialUrl) } : null);
  const [recents, setRecents] = useState(RECENTS);
  const [annotate, setAnnotate] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [promptText, setPromptText] = useState('');
  const [annotations, setAnnotations] = useState<BrowserAnnotation[]>([]);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [fitMode, setFitMode] = useState<FitMode>('Fit');
  const [xray, setXray] = useState(false);
  const [rulers, setRulers] = useState(false);
  const overflowRef = useRef<HTMLDivElement>(null);
  const deviceRef = useRef<HTMLDivElement>(null);
  const fitRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const refs = { overflow: overflowRef, device: deviceRef, fit: fitRef };
    const onDown = (e: MouseEvent) => {
      if (!refs[openMenu].current?.contains(e.target as Node)) setOpenMenu(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenMenu(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const toggleMenu = (menu: Exclude<OpenMenu, null>) =>
    setOpenMenu((cur) => (cur === menu ? null : menu));
  const submitValue = (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    setSubmitted({ q, url: searchUrlFor(q) });
    setAnnotate(false);
    setSelectedId(null);
    setOpenMenu(null);
  };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); submitValue(query); };
  const resetLanding = () => {
    setQuery(''); setSubmitted(null); setAnnotate(false); setSelectedId(null);
    setPromptText(''); setAnnotations([]); setOpenMenu(null);
  };
  const clearLocalNotes = () => {
    setAnnotations([]); setSelectedId(null); setPromptText(''); setOpenMenu(null);
  };
  const clearHistory = () => { setRecents([]); resetLanding(); };
  const copyUrl = () => {
    const text = submitted?.url || query.trim();
    if (text) navigator.clipboard?.writeText(text).catch(() => undefined);
    setOpenMenu(null);
  };
  const submitAnnotation = (block: AnnotateBlock) => {
    const next = addAnnotation(annotations, block.label, promptText);
    if (next !== annotations) { setAnnotations(next); setPromptText(''); setSelectedId(null); }
  };
  const selectBlock = (block: AnnotateBlock) => { setSelectedId(block.id); setPromptText(''); };
  const visibleRecents = filterRecents(query, recents);
  const overflowTop = [
    { label: 'Copy URL', onClick: copyUrl, disabled: false, title: undefined },
    { label: 'Capture Screenshot', onClick: undefined, disabled: true, title: "Screenshot capture isn't wired in this preview" },
    { label: 'Hard Reload', onClick: resetLanding, disabled: false, title: undefined },
  ];
  const overflowClear = [
    { label: 'Clear Browsing History', onClick: clearHistory },
    { label: 'Clear Cookies', onClick: clearLocalNotes },
    { label: 'Clear Cache', onClick: clearLocalNotes },
  ];
  const menuItem = (key: string, label: string, onClick?: () => void, disabled = false, title?: string) => (
    <button key={key} type="button" role="menuitem" className="brw-menu-item"
      disabled={disabled} title={title} onClick={onClick}>{label}</button>
  );

  return (
    <div className="rp brw-root" aria-label="Browser preview">
      <div className="rp-browser-bar brw-header">
        {NAV_BUTTONS.map(({ label, Icon, title }) => (
          <button key={label} type="button" className="rp-icon-btn" aria-label={label}
            disabled title={title}><Icon aria-hidden /></button>
        ))}
        <button type="button" className="rp-icon-btn" aria-label="Reload" title="Reload" onClick={resetLanding}>
          <RotateCw aria-hidden />
        </button>
        <form className="rp-url-pill" role="search" onSubmit={onSubmit}>
          <input className="rp-url-input" value={query} placeholder="Search or enter URL"
            onChange={(e) => setQuery(e.target.value)} aria-label="Search or enter URL"
            autoComplete="off" spellCheck={false} />
        </form>
        <button type="button" className={`brw-annotate-btn${annotate ? ' is-active' : ''}`}
          aria-pressed={annotate}
          onClick={() => { setAnnotate((v) => !v); setOpenMenu(null); }}>
          <MousePointerClick aria-hidden /> Annotate
        </button>
        <div className="brw-menu-wrap" ref={overflowRef}>
          <button type="button" className="rp-icon-btn" aria-label="Browser options"
            aria-haspopup="menu" aria-expanded={openMenu === 'overflow'}
            onClick={() => toggleMenu('overflow')}>
            <MoreHorizontal aria-hidden />
          </button>
          {openMenu === 'overflow' && (
            <div className="brw-menu" role="menu" aria-label="Browser options">
              {overflowTop.map((i) => menuItem(i.label, i.label, i.onClick, i.disabled, i.title))}
              <div className="brw-menu-divider" role="separator" />
              {overflowClear.map((i) => menuItem(i.label, i.label, i.onClick))}
            </div>
          )}
        </div>
      </div>

      {annotate && (
        <>
          <div className="brw-info-bar">
            <button type="button" className="rp-icon-btn brw-info-bar-close" aria-label="Exit Annotate"
              title="Exit Annotate" onClick={() => { setAnnotate(false); setSelectedId(null); }}>
              <X aria-hidden />
            </button>
            <span>
              <strong>Click</strong> or <strong>drag</strong> to select · Hold{' '}
              <strong>Space</strong> to use page · ↕ to adjust
            </span>
          </div>
          <div className="brw-device-bar">
            <div className="brw-menu-wrap" ref={deviceRef}>
              <button type="button" className="brw-device-btn" aria-haspopup="menu"
                aria-expanded={openMenu === 'device'} onClick={() => toggleMenu('device')}>
                {DEVICE_LABEL} <ChevronDown aria-hidden />
              </button>
              {openMenu === 'device' && (
                <div className="brw-menu brw-menu--left" role="menu" aria-label="Device">
                  <button type="button" role="menuitem" className="brw-menu-item"
                    onClick={() => setOpenMenu(null)}>
                    {DEVICE_LABEL} <Check aria-hidden className="brw-menu-check" /></button>
                </div>
              )}
            </div>
            <span className="brw-device-dims">{DEVICE_DIMENSIONS}</span>
            <span className="brw-device-sep" aria-hidden />
            <div className="brw-menu-wrap" ref={fitRef}>
              <button type="button" className="brw-device-btn" aria-haspopup="menu"
                aria-expanded={openMenu === 'fit'} onClick={() => toggleMenu('fit')}>
                {fitMode} <ChevronDown aria-hidden />
              </button>
              {openMenu === 'fit' && (
                <div className="brw-menu brw-menu--left" role="menu" aria-label="Fit">
                  {FIT_OPTIONS.map((option) => (
                    <button key={option} type="button" role="menuitem" className="brw-menu-item"
                      onClick={() => { setFitMode(option); setOpenMenu(null); }}>
                      {option}
                      {fitMode === option && <Check aria-hidden className="brw-menu-check" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span className="brw-device-spacer" />
            <button type="button" className={`brw-pill-toggle${xray ? ' is-on' : ''}`}
              aria-pressed={xray} onClick={() => setXray((v) => !v)}>
              <Eye aria-hidden /> X-ray
            </button>
            <button type="button" className={`brw-pill-toggle${rulers ? ' is-on' : ''}`}
              aria-pressed={rulers} onClick={() => setRulers((v) => !v)}>
              <Ruler aria-hidden /> Rulers
            </button>
          </div>
        </>
      )}

      {annotate ? (
        <div className={`brw-stage${rulers ? ' is-rulers' : ''}${xray ? ' is-xray' : ''}`}>
          <div className={`brw-page${fitMode === 'Fit' ? ' is-fit' : ' is-full'}`}>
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
                  <BlockSkeleton kind={block.kind} />
                  {selected && (
                    <form className="brw-prompt-chip" onClick={(e) => e.stopPropagation()}
                      onSubmit={(e) => { e.preventDefault(); submitAnnotation(block); }}>
                      <MousePointer2 aria-hidden />
                      <input className="brw-prompt-input" value={promptText} autoFocus
                        onChange={(e) => setPromptText(e.target.value)}
                        placeholder="Describe the change" aria-label="Describe the change" />
                      <button type="submit" className="brw-prompt-send"
                        aria-label="Add annotation" title="Add annotation"><Send aria-hidden /></button>
                    </form>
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
          <div className="brw-globe-tile"><Globe aria-hidden /></div>
          <div className="brw-results-query">{submitted.q}</div>
          <div className="brw-results-note">{"Live web preview isn't wired in this preview."}</div>
        </div>
      ) : (
        <div className="brw-landing">
          <div className="brw-landing-inner">
            <form className="brw-search-pill" role="search" onSubmit={onSubmit}>
              <Search aria-hidden />
              <input className="brw-search-input" value={query} placeholder="Search or enter URL…"
                onChange={(e) => setQuery(e.target.value)} aria-label="Search or enter URL"
                autoComplete="off" spellCheck={false} />
            </form>
            {visibleRecents.length > 0 && (
              <>
                <div className="brw-recents-label">Recents</div>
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
