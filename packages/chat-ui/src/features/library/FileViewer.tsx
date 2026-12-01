import { useEffect, useState } from 'react';
import { ArrowUp, Check, ChevronDown, Download, Eraser, FileText, GripVertical, History, Info, Maximize2, MessageSquare, Mic, MoreVertical, PenLine, Play, Plus, Scissors, Share2, SlidersHorizontal, Star, X } from 'lucide-react';
import { api } from '../../shared/lib/api';
import DownloadLink from '../../shared/ui/DownloadLink';
import { useFileURL } from '../../shared/ui/PrivateMedia';
import { libraryAPI } from '../../shared/graphql/library';
import { useLibraryDetail } from '../library/useLibraryDetail';
import MarkdownContent from '../chat/rendering/MarkdownContent';
import WordPreview, { type WordBlock } from '../library/WordPreview';
import WorkbookPreview, { type WorkbookSheet } from '../library/WorkbookPreview';
import { SlideSurface, type Slide } from '../library/PresentationPreview';
import { filePresentation } from '../library/filePresentation';
import PdfPreview from './PdfPreview';
import SlideFilmstrip from './SlideFilmstrip';
import PresentationOverlay from './PresentationOverlay';
import type { Attachment } from '../../shared/types';
import type { LibrarySource } from '../library/types';
import './viewer.css';

type Preview = {
  kind: string;
  text?: string;
  slides?: Slide[];
  pages?: WordBlock[][];
  sheets?: WorkbookSheet[];
  truncated: boolean;
};

export default function FileViewer({
  id,
  onClose,
  onAttach,
  onSource,
}: {
  id: string;
  onClose: () => void;
  onAttach?: (file: Attachment) => void;
  onSource?: (source: LibrarySource) => void;
}) {
  const state = useLibraryDetail(id);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [menu, setMenu] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState('Fit');
  const [slide, setSlide] = useState(0);
  const [present, setPresent] = useState<'audience' | 'notes' | null>(null);
  const [filmCollapsed, setFilmCollapsed] = useState(false);
  const file = state.data?.file;

  useEffect(() => {
    const controller = new AbortController();
    void api<Preview>(`/uploads/${id}/preview`, { signal: controller.signal })
      .then((value) => { if (!controller.signal.aborted) setPreview(value); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [id]);

  const media = useFileURL(id ? `/api/uploads/${id}` : '');
  const slides = preview?.slides ?? [];

  useEffect(() => {
    if (!slides.length || present) return;
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') setSlide((value) => Math.min(value + 1, slides.length - 1));
      if (event.key === 'ArrowLeft') setSlide((value) => Math.max(value - 1, 0));
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [slides.length, present]);

  if (!file) return <p role="status">Opening file…</p>;

  async function favorite() {
    const current = state.data?.file;
    if (!current) return;
    try {
      const updated = await libraryAPI.update({ id: current.id, revision: current.revision, starred: !current.starred });
      state.setData((previous) => (previous ? { ...previous, file: updated } : previous));
    } catch { /* keep previous state */ }
    setMenu('');
  }

  return (
    <div className="viewer-root">
      <header className="viewer-top">
        <div className="viewer-title-wrap">
          <button className="viewer-title" onClick={() => setMenu(menu === 'file' ? '' : 'file')}>
            {file.name} <ChevronDown size={14} />
          </button>
          {menu === 'file' && (
            <div className="viewer-menu">
              <div className="viewer-file-id"><strong>{file.name}</strong><small>Library</small></div>
              <button onClick={() => { setInfoOpen(true); setMenu(''); }}><Info size={15} /> File info</button>
              <button onClick={() => void favorite()}><Star size={15} /> {file.starred ? 'Remove from Favorites' : 'Add to Favorites'}</button>
              <button onClick={() => { setInfoOpen(true); setMenu('versions'); }}><History size={15} /> Version history</button>
            </div>
          )}
        </div>
        <div className="viewer-actions">
          <div className="viewer-menu-wrap">
            <button className="viewer-pill" onClick={() => setMenu(menu === 'zoom' ? '' : 'zoom')}>{zoom} <ChevronDown size={13} /></button>
            {menu === 'zoom' && (
              <div className="viewer-menu viewer-zoom-menu">
                {['25%', '50%', '100%', '200%', 'Fit'].map((value) => (
                  <button key={value} onClick={() => { setZoom(value); setMenu(''); }}>{value} {zoom === value && <Check size={13} />}</button>
                ))}
              </div>
            )}
          </div>
          {slides.length > 0 && (
            <div className="viewer-menu-wrap">
              <button className="viewer-pill" onClick={() => setMenu(menu === 'present' ? '' : 'present')}><Play size={14} /> Present <ChevronDown size={13} /></button>
              {menu === 'present' && (
                <div className="viewer-menu viewer-present-menu">
                  <button onClick={() => { setPresent('audience'); setMenu(''); }}>
                    <strong>Present</strong><small>One view for your audience, without notes</small>
                  </button>
                  <button onClick={() => { setPresent('notes'); setMenu(''); }}>
                    <strong>Present with notes</strong><small>One view for sharing, another for your notes</small>
                  </button>
                </div>
              )}
            </div>
          )}
          <DownloadLink className="viewer-icon" href={`/api/uploads/${file.id}`} download={file.name} aria-label="Download"><Download size={16} /></DownloadLink>
          <button className="viewer-icon" disabled aria-label="Share"><Share2 size={16} /></button>
          <button className="viewer-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
      </header>
      <div className="viewer-body">
        {slides.length === 0 && (preview?.pages?.length || file.mime === 'application/pdf') ? (
          <aside className="viewer-page-nav" aria-label="Document pages">
            {Array.from({ length: Math.min(preview?.pages?.length || 1, 20) }, (_, index) => (
              <button
                key={index}
                className={page === index ? 'is-active' : ''}
                aria-label={`Page ${index + 1}`}
                onClick={() => setPage(index)}
              />
            ))}
          </aside>
        ) : null}
        {slides.length > 0 && (
          <SlideFilmstrip
            slides={slides}
            active={slide}
            collapsed={filmCollapsed}
            onSelect={setSlide}
            onToggle={() => setFilmCollapsed((value) => !value)}
          />
        )}
        <div className="viewer-stage">
          <div
            className="viewer-zoom"
            style={{ zoom: zoom === 'Fit' ? 1 : Number.parseInt(zoom, 10) / 100 }}
          >
          {slides.length > 0 ? (
            <SlideSurface slide={slides[slide] ?? slides[0]} />
          ) : preview?.pages?.some((page) => page.length) ? (
            <WordPreview pages={preview.pages} />
          ) : preview?.sheets?.length ? (
            <WorkbookPreview sheets={preview.sheets} />
          ) : file.mime === 'application/pdf' && media.url ? (
            <PdfPreview url={media.url} />
          ) : file.mime.startsWith('image/') && media.url ? (
            <div className="viewer-image-wrap">
              <img className="viewer-image" src={media.url} alt={file.name} />
              <div className="viewer-image-tools">
                <button disabled aria-label="Move"><GripVertical size={14} /></button>
                <button disabled><PenLine size={14} /> Markup</button>
                <button disabled><MessageSquare size={14} /> Comment</button>
                <button disabled><Scissors size={14} /> Remove BG</button>
                <button disabled><Eraser size={14} /> Erase</button>
                <button disabled><Maximize2 size={14} /> Resize</button>
              </div>
            </div>
          ) : preview?.kind === 'markdown' ? (
            <MarkdownContent content={preview.text ?? ''} />
          ) : preview?.text ? (
            <pre className="viewer-text">{preview.text}</pre>
          ) : (
            <div className="viewer-unavailable">
              <FileTextIcon />
              <h3>Preview not available</h3>
              <p>{file.name}</p>
              <p>This file type can be downloaded or attached to ChatGPT.</p>
              <DownloadLink href={`/api/uploads/${file.id}`} download={file.name}>Download file</DownloadLink>
            </div>
          )}
          </div>
        </div>
        {infoOpen && (
        <aside className="viewer-info">
          <button className="viewer-info-close" onClick={() => { setInfoOpen(false); setMenu(''); }} aria-label="Close panel">×</button>
          {menu === 'versions' ? (
            <div><button onClick={() => setMenu('')}>← File info</button><h3>Version history</h3><p>Revision {file.revision}</p><p>Older versions need backend support.</p></div>
          ) : (
            <>
              <h3>File info</h3>
              <p className="viewer-info-name">{file.name}</p>
              <p className="viewer-info-path">Library /</p>
              <dl className="viewer-meta">
                <dt>Type</dt><dd>{filePresentation(file).label}</dd>
                <dt>Size</dt><dd>{(file.size / 1024).toFixed(1)} kB</dd>
                <dt>Added</dt><dd>{new Date(file.createdAt).toLocaleString()}</dd>
              </dl>
              <div className="viewer-actions-column">
                <DownloadLink href={`/api/uploads/${file.id}`} download={file.name}>Download</DownloadLink>
                <button disabled>Share</button>
                <button disabled onClick={() => onAttach?.({ id: file.id, name: file.name, mime: file.mime, size: file.size })}>Use in chat</button>
                <button disabled>Favorite</button>
              </div>
              <h4>Related chats</h4>
              <button disabled onClick={() => state.data?.sources[0] && onSource?.(state.data.sources[0])}>
                {state.data?.sources[0]?.title ?? 'No related chats'}
              </button>
              <h4>Your access</h4><p>Owner</p>
            </>
          )}
        </aside>
        )}
      </div>
      <div className="viewer-composer">
        <div className="viewer-composer-top">
          <button disabled aria-label="Move"><GripVertical size={15} /></button>
          <span>New chat</span>
          <button disabled aria-label="Options"><MoreVertical size={15} /></button>
        </div>
        <div className="viewer-composer-bottom">
          <button disabled aria-label="Add"><Plus size={16} /></button>
          <input disabled placeholder="Ask about this file" aria-label="Ask about this file" />
          <button disabled aria-label="Settings"><SlidersHorizontal size={15} /></button>
          <button disabled aria-label="Dictate"><Mic size={15} /></button>
          <button className="viewer-send" disabled aria-label="Send"><ArrowUp size={15} /></button>
        </div>
      </div>
      {present && slides.length > 0 && (
        <PresentationOverlay
          slides={slides}
          start={slide}
          notes={present === 'notes'}
          onClose={() => setPresent(null)}
        />
      )}
    </div>
  );
}

function FileTextIcon() {
  return <FileText size={32} strokeWidth={1.4} />;
}
