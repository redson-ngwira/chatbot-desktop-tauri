import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { X, ExternalLink, Download, FileText, Maximize2, Minimize2 } from 'lucide-react';
import { detailStore, closeDetail, type DetailFile } from './store';
import { SourceDetails, SourceList } from './SourceDetails';
import VideoDetails from './VideoDetails';
import PlaceDetails from './PlaceDetails';
import MarkdownContent from '../rendering/MarkdownContent';
import DocumentPreview from '../../library/DocumentPreview';
import FilePreviewTabs from './FilePreviewTabs';
import SourceFileMark from '../../files/SourceFileMark';
import type { SourceSuggestion } from '../../files/SourceDocument';
import { sourceFileType } from '../../files/sourceFile';
import DownloadLink from '../../../shared/ui/DownloadLink';
import { fileSize } from '../../../shared/lib/fileSize';
import './details.css';
const PdfPreview = lazy(() => import('../../library/PdfPreview'));

function ChatPdfPreview({ id, name }: { id: string; name: string }) {
  return (
    <Suspense fallback={<p role="status">Preparing PDF preview…</p>}>
      <PdfPreview url={`/api/uploads/${encodeURIComponent(id)}/inline`} name={name} />
    </Suspense>
  );
}
export default function DetailPanelHost({ hidden = false, onSuggest }: {
  hidden?: boolean;
  onSuggest?: (file: DetailFile, suggestion: SourceSuggestion) => void;
}) {
  const detail = useSyncExternalStore(
      detailStore.subscribe,
      detailStore.snapshot,
      detailStore.serverSnapshot,
    ),
    root = useRef<HTMLElement>(null);
  const [mobile, setMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1100px)').matches,
  );
  const open = !!detail && !hidden;
  const [expanded, setExpanded] = useState(false);
  const full = expanded && detail?.kind === 'document' && !mobile;
  const modal = mobile || full;
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1100px)'),
      change = () => setMobile(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    if (!open) return;
    document.documentElement.dataset.chatDetails = 'open';
    const app = document.querySelector<HTMLElement>('.app'),
      wasInert = app?.inert ?? false;
    if (modal && app) app.inert = true;
    const panel = root.current;
    panel?.focus();
    const key = (event: KeyboardEvent) => {
      if (panel?.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (full) setExpanded(false);
        else closeDetail();
      }
      if (event.key === 'Tab' && modal && panel) {
        const items = [
          ...panel.querySelectorAll<HTMLElement>(
            'button:not(:disabled),a[href],input,select,textarea,iframe,[tabindex="0"]',
          ),
        ].filter((item) => item.tabIndex >= 0 && item.getClientRects().length);
        const first = items[0],
          last = items.at(-1);
        if (
          event.shiftKey &&
          (document.activeElement === first || document.activeElement === panel)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      delete document.documentElement.dataset.chatDetails;
      if (modal && app) app.inert = wasInert;
      document.removeEventListener('keydown', key);
    };
  }, [open, modal, full]);
  useEffect(() => {
    if (!detail || detail.kind !== 'document') setExpanded(false);
  }, [detail]);
  useEffect(() => () => closeDetail(), []);
  useEffect(() => {
    if (open) {
      const body = root.current?.querySelector<HTMLElement>('.detail-body');
      if (body) body.scrollTop = 0;
    }
  }, [detail, open]);
  if (!detail || !open) return null;
  const title =
    detail.kind === 'document'
      ? detail.file.name
      : detail.kind === 'sources'
        ? 'Sources'
        : detail.kind === 'source'
          ? 'Source details'
          : detail.kind === 'topic'
            ? 'About this topic'
            : detail.kind === 'video'
              ? 'Video details'
              : 'Place details';
  const fileTabs =
    detail.kind === 'document' && (detail.files?.length ?? 0) > 1 ? detail.files : undefined;
  return createPortal(
    <>
      {mobile && (
        <button
          type="button"
          className="detail-scrim"
          aria-label="Close details"
          onClick={closeDetail}
        />
      )}
      <aside
        ref={root}
        className={`detail-panel ${detail.kind === 'document' ? 'detail-document' : ''}${
          detail.kind === 'document' && detail.file.mime?.includes('presentationml')
            ? ' detail-presentation'
            : ''
        }`}
        data-expanded={full || undefined}
        role={modal ? 'dialog' : 'complementary'}
        aria-modal={modal || undefined}
        aria-label={title}
        tabIndex={-1}
      >
        <header>
          {detail.kind === 'document' ? (
            <div className="detail-file-heading">
              <span className="detail-file-icon">
                {sourceFileType(detail.file.name) ? (
                  <SourceFileMark name={detail.file.name} />
                ) : (
                  <FileText size={18} aria-hidden />
                )}
              </span>
              <div>
                <h2>{title}</h2>
                {typeof detail.file.size === 'number' && (
                  <small title={`${detail.file.size.toLocaleString()} bytes`}>
                    {fileSize(detail.file.size)}
                  </small>
                )}
              </div>
            </div>
          ) : (
            <h2>{title}</h2>
          )}
          <div className="detail-header-actions">
            {detail.kind === 'document' && (
              <DownloadLink
                className="icon-button"
                href={`/api/uploads/${detail.file.id}`}
                download={detail.file.name}
                aria-label={`Download ${detail.file.name}`}
              >
                <Download size={17} />
              </DownloadLink>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label="Close details"
              onClick={closeDetail}
            >
              <X size={19} />
            </button>
            {detail.kind === 'document' && !mobile && (
              <button type="button" className="icon-button" onClick={() => setExpanded(!full)}
                aria-label={full ? 'Show conversation beside file' : 'Expand file preview'}
                title={full ? 'Show conversation' : 'Expand file preview'}>
                {full ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
              </button>
            )}
          </div>
        </header>
        {fileTabs && detail.kind === 'document' && (
          <FilePreviewTabs files={fileTabs} active={detail.file.id} />
        )}
        <div
          className="detail-body"
          id={fileTabs ? 'detail-file-content' : undefined}
          role={fileTabs ? 'tabpanel' : undefined}
          aria-labelledby={
            fileTabs && detail.kind === 'document' ? `detail-tab-${detail.file.id}` : undefined
          }
          key={
            detail.kind === 'document'
              ? detail.file.id
              : detail.kind === 'video'
                ? detail.video.id
                : detail.kind === 'place'
                  ? detail.place.id
                  : detail.kind === 'source'
                    ? detail.source.url
                    : detail.kind === 'topic'
                      ? detail.topic.source.url + detail.topic.title
                      : title
          }
        >
          {detail.kind === 'document' ? (
            detail.file.mime === 'application/pdf' ? (
              <ChatPdfPreview id={detail.file.id} name={detail.file.name} />
            ) : (
              <DocumentPreview id={detail.file.id} name={detail.file.name}
                onSuggest={onSuggest ? (suggestion) => onSuggest(detail.file, suggestion) : undefined} />
            )
          ) : detail.kind === 'sources' ? (
            <SourceList sources={detail.sources} />
          ) : detail.kind === 'source' ? (
            <SourceDetails source={detail.source} related={detail.related} />
          ) : detail.kind === 'video' ? (
            <VideoDetails video={detail.video} />
          ) : detail.kind === 'place' ? (
            <PlaceDetails place={detail.place} />
          ) : (
            <>
              {detail.topic.image && (
                <img
                  className="detail-hero"
                  src={detail.topic.image.url}
                  alt={detail.topic.image.title}
                  referrerPolicy="no-referrer"
                />
              )}
              <h3>{detail.topic.title}</h3>
              <h4>AI overview</h4>
              <MarkdownContent content={detail.topic.description} />
              <a
                className="detail-outbound"
                href={detail.topic.source.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Visit source
                <ExternalLink size={14} />
              </a>
              <hr />
              <SourceDetails source={detail.topic.source} />
            </>
          )}
        </div>
      </aside>
    </>,
    document.body,
  );
}
