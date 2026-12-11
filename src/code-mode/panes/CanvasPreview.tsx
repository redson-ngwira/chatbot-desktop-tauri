// Canvas preview surface: sandboxed HTML frames, live TSX/JSON
// children, zoom, and Cursor-style Annotate mode — hover any
// element to see its component label, click or drag to select it
// (↑/↓ adjusts parent/child), write a note, and send it with a
// cropped screenshot attached. Batch edits collect numbered pins
// and send them all as one message (docs/agent/design-mode).
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { ArrowUp, Crosshair, Minus, Plus, Send, X } from 'lucide-react';
import { useCanvasAnnotate } from './useCanvasAnnotate.ts';
import type { TargetRect } from './canvasAnnotate.ts';
import type { SelectionRef } from './paneModel.ts';

const previewPolicy = "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

export function HtmlCanvas({ title, html }: { title: string; html: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const document = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${previewPolicy}">${html}`;
    const objectUrl = URL.createObjectURL(new Blob([document], { type: 'text/html' }));
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [html]);

  return url ? <iframe src={url} className="cvp-html-frame" sandbox="" referrerPolicy="no-referrer" title={title} /> : null;
}

export function CanvasPreview({ file, children, onFeedback, onCaptureUpload, zoom = 1, onZoomChange }: {
  file: string;
  children: ReactNode;
  onFeedback?: (text: string, opts?: { attachmentIds?: string[] }) => Promise<void>;
  onCaptureUpload?: (blob: Blob, name: string) => Promise<string>;
  zoom?: number;
  onZoomChange?: (zoom: number) => void;
}) {
  const {
    annotating, hover, selected, noteText, setNoteText, batchOn, setBatchOn, pins, dragArea,
    paging, sending, error, contentRef, onMove, onDown, onUp, submitNote, sendPins, setPins,
    toggleAnnotate, setSelected,
  } = useCanvasAnnotate({ file, onFeedback, onCaptureUpload });
  const outlineAt = (rect: TargetRect) => ({
    left: rect.left, top: rect.top, width: rect.width, height: rect.height,
  });

  return (
    <div className="cvp-preview" onKeyDown={(event) => {
      if (event.key === 'Escape' && annotating && !selected) { event.stopPropagation(); toggleAnnotate(); }
    }}>
      {onFeedback || onZoomChange ? (
        <div className="cvp-preview-toolbar">
          {onFeedback ? (
            <button type="button" className="cvp-annotate" aria-pressed={annotating} onClick={toggleAnnotate}>
              <Crosshair size={14} aria-hidden /> Annotate
            </button>
          ) : null}
          {annotating ? <span>Click or drag to select · Hold Space to page · ↑↓ to adjust</span> : null}
          {onZoomChange ? (
            <span className="cvp-zoom-pill" role="group" aria-label="Canvas zoom">
              <button type="button" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => onZoomChange(Math.max(0.5, Math.round((zoom - 0.1) * 10) / 10))}><Minus size={12} aria-hidden /></button>
              <button type="button" aria-label="Reset zoom" onClick={() => onZoomChange(1)}>{Math.round(zoom * 100)}%</button>
              <button type="button" aria-label="Zoom in" disabled={zoom >= 1.5} onClick={() => onZoomChange(Math.min(1.5, Math.round((zoom + 0.1) * 10) / 10))}><Plus size={12} aria-hidden /></button>
            </span>
          ) : null}
        </div>
      ) : null}
      <div ref={contentRef} className="cvp-preview-content" data-annotating={annotating || undefined}
        onMouseMove={onMove} onMouseDownCapture={onDown} onMouseUp={onUp}
        style={{ ...(zoom !== 1 ? ({ zoom } as CSSProperties) : {}), ...(annotating && !paging ? { cursor: 'crosshair' } : {}) }}>
        {children}
        {annotating && hover && !dragArea ? (
          <div className="cvp-annotate-ui cvp-hover-outline" style={outlineAt(hover.rect)} aria-hidden="true">
            <span className="cvp-hover-label">{hover.label}</span>
          </div>
        ) : null}
        {dragArea ? <div className="cvp-annotate-ui cvp-area-outline" style={outlineAt(dragArea)} aria-hidden="true" /> : null}
        {selected ? (
          <div className="cvp-annotate-ui cvp-selected-outline" style={outlineAt(selected.crop && selected.el ? {
            left: selected.rect.left + selected.crop.left, top: selected.rect.top + selected.crop.top,
            width: selected.crop.width, height: selected.crop.height,
          } : selected.rect)} aria-hidden="true" />
        ) : null}
        {pins.map((pin, i) => (
          <span key={pin.id} className="cvp-annotate-ui cvp-pin cvp-pin--existing" title={`${pin.label}: ${pin.comment}`}
            style={{ left: pin.rect.left, top: pin.rect.top }}>{i + 1}</span>
        ))}
        {selected ? (
          <form className="cvp-annotate-ui cvp-note-card"
            style={{
              left: Math.max(8, Math.min(selected.rect.left, (contentRef.current?.clientWidth ?? 600) - 330)),
              top: selected.rect.top + selected.rect.height + 8,
            }}
            onSubmit={(e) => { e.preventDefault(); void submitNote(); }}
            onMouseDown={(e) => e.stopPropagation()}>
            <span className="cvp-note-chip">{selected.label}</span>
            <input autoFocus value={noteText} onChange={(e) => setNoteText(e.target.value)}
              placeholder="Describe the change" aria-label="Annotation comment" maxLength={2000} />
            <span className="cvp-note-row">
              <label className="cvp-note-batch">
                Batch edits
                <input type="checkbox" checked={batchOn} onChange={(e) => setBatchOn(e.target.checked)}
                  aria-label="Batch edits" />
              </label>
              <span className="cvp-note-spacer" />
              <button type="button" className="rp-icon-btn" aria-label="Cancel note"
                onClick={() => { setSelected(null); setNoteText(''); }}>
                <X size={13} aria-hidden />
              </button>
              <button type="submit" className="cvp-note-send" aria-label={batchOn ? 'Save note pin' : 'Send note'}
                title={batchOn ? 'Save pin (batch)' : 'Send note'} disabled={sending || !noteText.trim()}>
                <ArrowUp size={14} aria-hidden />
              </button>
            </span>
          </form>
        ) : null}
      </div>
      {pins.length > 0 ? (
        <div className="cvp-annotate-carrier cvp-annotate-ui" role="group" aria-label="Pending annotations">
          <span>{pins.length} note{pins.length === 1 ? '' : 's'} pending</span>
          <button type="button" onClick={() => setPins([])}>Clear all</button>
          <button type="button" className="cvp-note-send" disabled={sending} onClick={() => void sendPins()}
            aria-label={`Send ${pins.length} annotation${pins.length === 1 ? '' : 's'}`}>
            <Send size={13} aria-hidden /> Send ({pins.length})
          </button>
        </div>
      ) : null}
      {error ? <p className="cvp-callout" role="alert">{error}</p> : null}
    </div>
  );
}

// Re-exported for callers that typed against the old preview API.
export type { SelectionRef };
