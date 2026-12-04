import { useEffect, useState } from 'react';
import { Check, ChevronDown, Download, FileText, FolderInput, History, Info, Mic, Play, Share2, Star, X } from 'lucide-react';
import { api, APIError } from '../../shared/lib/api';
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
type SpeechInput = {
  lang: string;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  start: () => void;
};
const speech = globalThis as typeof globalThis & {
  SpeechRecognition?: new () => SpeechInput;
  webkitSpeechRecognition?: new () => SpeechInput;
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
  onAttach?: (file: Attachment, question?: string) => void;
  onSource?: (source: LibrarySource) => void;
  onOpenFile?: (id: string) => void;
}) {
  const state = useLibraryDetail(id);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [previewVersion, setPreviewVersion] = useState(0);
  const [actionError, setActionError] = useState('');
  const [savingFavorite, setSavingFavorite] = useState(false);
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
  const revision = file?.revision;
  const mime = file?.mime;
  const pdf = mime === 'application/pdf';
  const image = mime?.startsWith('image/') ?? false;
  const audio = mime?.startsWith('audio/') ?? false;
  const video = mime?.startsWith('video/') ?? false;
  const Recognition = speech.SpeechRecognition || speech.webkitSpeechRecognition;

  useEffect(() => {
    if (!mime || pdf || image || audio || video) {
      setPreview(null);
      setPreviewLoading(false);
      setPreviewError('');
      return;
    }
    const controller = new AbortController();
    setPreviewLoading(true);
    setPreview(null);
    setPreviewError('');
    void api<Preview>(`/uploads/${id}/preview`, { signal: controller.signal })
      .then((value) => { if (!controller.signal.aborted) setPreview(value); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !(error instanceof APIError && error.status === 415)) {
          setPreviewError(error instanceof Error ? error.message : 'Could not open the preview.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setPreviewLoading(false); });
    return () => controller.abort();
  }, [id, mime, pdf, image, audio, video, previewVersion, revision]);

  const media = useFileURL(
    image || audio || video ? `/api/uploads/${id}/inline?revision=${revision}` : '',
  );
  const slides = preview?.slides ?? [];

  useEffect(() => {
    if (!slides.length || present) return;
    const keys = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return;
      if (event.key === 'ArrowRight') setSlide((value) => Math.min(value + 1, slides.length - 1));
      if (event.key === 'ArrowLeft') setSlide((value) => Math.max(value - 1, 0));
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [slides.length, present]);

  if (!file) return (
    <section className="viewer-feedback">
      {state.error ? (
        <>
          <p role="alert">{state.error}</p>
          <button type="button" className="secondary-button" onClick={state.reload}>Retry</button>
        </>
      ) : <p role="status">Opening file…</p>}
      <button type="button" className="secondary-button" onClick={onClose}>Back to library</button>
    </section>
  );

  async function favorite() {
    const current = state.data?.file;
    if (!current || savingFavorite) return;
    setActionError('');
    setSavingFavorite(true);
    try {
      const updated = await libraryAPI.update({ id: current.id, revision: current.revision, starred: !current.starred });
      state.setData((previous) => (previous ? { ...previous, file: updated } : previous));
      libraryChanged(userId);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not change favorites.');
      state.reload();
    } finally {
      setSavingFavorite(false);
    }
    setMenu('');
  }

  function attach(prompt?: string) {
    if (!file) return;
    onAttach?.({ id: file.id, name: file.name, mime: file.mime, size: file.size }, prompt);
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
              <button disabled={savingFavorite} onClick={() => void favorite()}><Star size={15} /> {file.starred ? 'Remove from favorites' : 'Add to favorites'}</button>
              <button onClick={() => { setMenu(''); setMoveOpen(true); }}><FolderInput size={15} /> Move to folder</button>
              <button onClick={() => { setInfoOpen(true); setMenu('versions'); }}><History size={15} /> Version history</button>
            </div>
          )}
        </div>
        <div className="viewer-actions">
          {!pdf && !audio && !video && <div className="viewer-menu-wrap">
            <button className="viewer-pill" onClick={() => setMenu(menu === 'zoom' ? '' : 'zoom')}>{zoom} <ChevronDown size={13} /></button>
            {menu === 'zoom' && (
              <div className="viewer-menu viewer-zoom-menu">
                {['25%', '50%', '100%', '200%', 'Fit'].map((value) => (
                  <button key={value} onClick={() => { setZoom(value); setMenu(''); }}>{value} {zoom === value && <Check size={13} />}</button>
                ))}
              </div>
            )}
          </div>}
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
      {actionError && <p className="form-error viewer-action-error" role="alert">{actionError}</p>}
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
            style={{ zoom: zoom === 'Fit' || pdf || audio || video ? 1 : Number.parseInt(zoom, 10) / 100 }}
          >
          {previewLoading && !preview ? (
            <p role="status">Loading preview…</p>
          ) : media.error || previewError ? (
            <div className="viewer-unavailable">
              <p role="alert">{media.error || previewError}</p>
              {previewError && (
                <button type="button" className="secondary-button" onClick={() => setPreviewVersion((current) => current + 1)}>Retry preview</button>
              )}
              <DownloadLink href={`/api/uploads/${file.id}`} download={file.name}>Download file</DownloadLink>
            </div>
          ) : slides.length > 0 ? (
            <SlideSurface slide={slides[slide] ?? slides[0]} />
          ) : preview?.pages?.some((page) => page.length) ? (
            <WordPreview pages={preview.pages} />
          ) : preview?.sheets?.length ? (
            <WorkbookPreview sheets={preview.sheets} />
          ) : pdf ? (
            <PdfPreview url={`/api/uploads/${id}/inline?revision=${revision}`} name={file.name} />
          ) : audio ? (
            media.url ? <audio controls src={media.url} aria-label={file.name} /> : <p role="status">Loading audio…</p>
          ) : video ? (
            media.url ? <video className="viewer-image" controls playsInline src={media.url} aria-label={file.name} /> : <p role="status">Loading video…</p>
          ) : image && media.url ? (
            <ImageTools
              fileId={file.id}
              url={media.url}
              onEdited={(nextId) => {
                libraryChanged(userId);
                if (onOpenFile) onOpenFile(nextId);
                else window.location.assign(`/library/${nextId}`);
              }}
              onError={(message) => setImageError(message)}
            />
          ) : image ? (
            <p role="status">Loading image…</p>
          ) : preview?.kind === 'markdown' ? (
            <MarkdownContent content={preview.text ?? ''} />
          ) : preview?.text ? (
            <pre className="viewer-text">{preview.text}</pre>
          ) : (
            <div className="viewer-unavailable">
              <FileTextIcon />
              <h3>Preview not available</h3>
              <p>{file.name}</p>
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
              <VersionHistory file={file} userId={userId} onChanged={state.reload} />
            </div>
          ) : (
            <>
              <h3>File info</h3>
              <p className="viewer-info-name">{file.name}</p>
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
                  onClick={() => attach()}
                >
                  Use in chat
                </button>
                <button onClick={() => setMoveOpen(true)}>Move to folder</button>
                <button disabled={savingFavorite} onClick={() => void favorite()}>
                  {file.starred ? 'Remove from favorites' : 'Add to favorites'}
                </button>
              </div>
              <h4>Related chats</h4>
              {state.data?.sources.length ? (
                <ul className="viewer-related-chats">
                  {state.data.sources.map((source) => (
                    <li key={`${source.conversationId}:${source.messageId}:${source.versionId || ''}`}>
                      <button type="button" disabled={!onSource} onClick={() => onSource?.(source)}>{source.title}</button>
                    </li>
                  ))}
                </ul>
              ) : <p>No related chats</p>}
              {state.data?.hasMoreSources && (
                <button type="button" disabled={state.loadingMore} onClick={() => void state.loadMore()}>
                  {state.loadingMore ? 'Loading…' : 'More related chats'}
                </button>
              )}
            </>
          )}
        </aside>
        )}
      </div>
      {onAttach && <div className="viewer-composer">
        <form
          className="viewer-composer-bottom"
          onSubmit={(event) => {
            event.preventDefault();
            if (question.trim()) attach(question);
          }}
        >
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask about this file"
            aria-label="Ask about this file"
            maxLength={2000}
          />
          {Recognition && (
            <button
              type="button"
              aria-label="Dictate"
              onClick={() => {
                try {
                  const recognition = new Recognition();
                  recognition.lang = navigator.language;
                  recognition.onresult = (event) => {
                    const transcript = event.results[0]?.[0]?.transcript;
                    if (transcript) setQuestion((current) => [current, transcript].filter(Boolean).join(' ').slice(0, 2000));
                  };
                  recognition.start();
                } catch {
                  setActionError('Dictation could not start. You can type your question.');
                }
              }}
            >
              <Mic size={15} />
            </button>
          )}
          <button className="viewer-open-chat" type="submit" disabled={!question.trim()}>Open in chat</button>
        </form>
      </div>}
      {shareOpen && file && (
        <FileShareDialog file={file} onClose={() => setShareOpen(false)} />
      )}
      {moveOpen && file && (
        <MoveFileDialog file={file} userId={userId} onMoved={state.reload} onClose={() => setMoveOpen(false)} />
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
