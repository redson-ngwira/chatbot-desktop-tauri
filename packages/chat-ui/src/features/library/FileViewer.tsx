import { useEffect, useState } from 'react';
import { ArrowUp, Check, ChevronDown, Download, FileText, GripVertical, History, Info, Mic, MoreVertical, Play, Plus, Share2, SlidersHorizontal, Star, X } from 'lucide-react';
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
import VersionHistory from './VersionHistory';
import FileShareDialog from './FileShareDialog';
import { libraryChanged } from './events';
import ImageTools from './ImageTools';
import MoveFileDialog from './MoveFileDialog';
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
  userId,
  onClose,
  onAttach,
  onSource,
  onOpenFile,
}: {
  id: string;
  userId: string;
  onClose: () => void;
  onAttach?: (file: Attachment) => void;
  onSource?: (source: LibrarySource) => void;
  onOpenFile?: (id: string) => void;
}) {
  const state = useLibraryDetail(id);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [menu, setMenu] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [imageError, setImageError] = useState('');
  const [moveOpen, setMoveOpen] = useState(false);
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
  const pdfMedia = useFileURL(id ? `/api/uploads/${id}/inline` : '');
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
          <button className="viewer-icon" aria-label="Share" onClick={() => setShareOpen(true)}><Share2 size={16} /></button>
          <button className="viewer-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
      </header>
      <div className="viewer-body">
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
            <PdfPreview url={pdfMedia.url || media.url} />
          ) : file.mime.startsWith('image/') && media.url ? (
            <ImageTools
              fileId={file.id}
              url={media.url}
              onEdited={(nextId) => (onOpenFile ? onOpenFile(nextId) : window.location.assign(`/library/${nextId}`))}
              onError={(message) => setImageError(message)}
            />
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
          {imageError && (
            <p className="viewer-image-error" role="alert">
              {imageError}
              <button onClick={() => setImageError('')} aria-label="Dismiss">×</button>
            </p>
          )}
        </div>
        {infoOpen && (
        <aside className="viewer-info">
          <button className="viewer-info-close" onClick={() => { setInfoOpen(false); setMenu(''); }} aria-label="Close panel">×</button>
          {menu === 'versions' ? (
            <div>
              <button onClick={() => setMenu('')}>← File info</button>
              <VersionHistory file={file} />
            </div>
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
                <button onClick={() => setShareOpen(true)}>Share</button>
                <button
                  disabled={!onAttach}
                  onClick={() => {
                    onAttach?.({ id: file.id, name: file.name, mime: file.mime, size: file.size });
                    onClose();
                  }}
                >
                  Use in chat
                </button>
                <button
                  onClick={() => {
                    void libraryAPI
                      .update({ id: file.id, revision: file.revision, starred: !file.starred })
                      .then(() => {
                        libraryChanged(file.id);
                        state.reload();
                      });
                  }}
                >
                  {file.starred ? 'Remove from favorites' : 'Add to favorites'}
                </button>
              </div>
              <h4>Related chats</h4>
              <button
                disabled={!state.data?.sources[0] || !onSource}
                onClick={() => state.data?.sources[0] && onSource?.(state.data.sources[0])}
              >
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
          <button aria-label="Move to folder" title="Move to folder" onClick={() => setMoveOpen(true)}>
            <GripVertical size={15} />
          </button>
          <span>New chat</span>
          <button
            aria-label="Options"
            title="File options"
            onClick={() => { setInfoOpen(true); setMenu(''); }}
          >
            <MoreVertical size={15} />
          </button>
        </div>
        <form
          className="viewer-composer-bottom"
          onSubmit={(event) => {
            event.preventDefault();
            if (!file || !onAttach || !question.trim()) return;
            onAttach({ id: file.id, name: file.name, mime: file.mime, size: file.size });
            onClose();
          }}
        >
          <button
            type="button"
            aria-label="File options"
            onClick={() => setInfoOpen(true)}
            title="File options"
          >
            <Plus size={16} />
          </button>
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask about this file"
            aria-label="Ask about this file"
          />
          <button
            type="button"
            aria-label="File info"
            onClick={() => { setInfoOpen(true); setMenu(''); }}
          >
            <SlidersHorizontal size={15} />
          </button>
          <button
            type="button"
            aria-label="Dictate"
            disabled={!('SpeechRecognition' in globalThis || 'webkitSpeechRecognition' in globalThis)}
            onClick={() => {
              const Recognition =
                (globalThis as unknown as { SpeechRecognition?: new () => any }).SpeechRecognition ||
                (globalThis as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
              if (!Recognition) return;
              const recognition = new Recognition();
              recognition.lang = navigator.language || 'en-US';
              recognition.onresult = (event: any) => {
                const text = event.results?.[0]?.[0]?.transcript;
                if (text) setQuestion((previous) => `${previous}${previous ? ' ' : ''}${text}`);
              };
              recognition.start();
            }}
          >
            <Mic size={15} />
          </button>
          <button className="viewer-send" type="submit" disabled={!question.trim() || !onAttach} aria-label="Send">
            <ArrowUp size={15} />
          </button>
        </form>
      </div>
      {shareOpen && file && (
        <FileShareDialog file={file} onClose={() => setShareOpen(false)} />
      )}
      {moveOpen && file && (
        <MoveFileDialog file={file} userId={userId} onClose={() => setMoveOpen(false)} />
      )}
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
