import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { Crosshair, Send, X } from 'lucide-react';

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

interface Selection { label: string; x?: number; y?: number }

export function CanvasPreview({ file, children, onFeedback }: {
  file: string;
  children: ReactNode;
  onFeedback?: (text: string) => Promise<void>;
}) {
  const [annotating, setAnnotating] = useState(false);
  const [selection, setSelection] = useState<Selection>();
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  function toggle() {
    setAnnotating((value) => !value);
    setSelection(undefined);
    setError('');
  }

  function select(event: MouseEvent<HTMLDivElement>) {
    if (!annotating || !(event.target instanceof Element)) return;
    const block = event.target.closest<HTMLElement>('[data-canvas-block]');
    if (block) {
      event.preventDefault();
      event.stopPropagation();
      setSelection({ label: block.dataset.canvasBlock ?? 'Canvas block' });
      return;
    }
    if (!event.target.classList.contains('cvp-annotation-overlay')) return;
    const bounds = event.target.getBoundingClientRect();
    const x = Math.round((event.clientX - bounds.left) * 100 / bounds.width);
    const y = Math.round((event.clientY - bounds.top) * 100 / bounds.height);
    setSelection({ label: `Canvas at ${x}% across, ${y}% down`, x, y });
  }

  async function send(): Promise<void> {
    if (!selection || !feedback.trim() || !onFeedback || sending) return;
    setSending(true);
    setError('');
    try {
      await onFeedback(`Update the existing canvas file ${JSON.stringify(file)}. Selected area: ${selection.label}.\n\n${feedback.trim()}`);
      setFeedback('');
      setAnnotating(false);
      setSelection(undefined);
    } catch (e) {
      setError(String(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="cvp-preview" onKeyDown={(event) => {
      if (event.key === 'Escape' && annotating) { event.stopPropagation(); toggle(); }
    }}>
      {onFeedback ? (
        <div className="cvp-preview-toolbar">
          <button type="button" className="cvp-annotate" aria-pressed={annotating} onClick={toggle}>
            {annotating ? <X size={14} aria-hidden /> : <Crosshair size={14} aria-hidden />}
            {annotating ? 'Done selecting' : 'Annotate'}
          </button>
          {annotating ? <span>Choose the part you want Agent to change.</span> : null}
        </div>
      ) : null}
      <div className="cvp-preview-content" data-annotating={annotating || undefined} onClickCapture={select}>
        {children}
        {annotating && file.endsWith('.canvas.html') ? (
          <div className="cvp-annotation-overlay" aria-label="Canvas point selection">
            {selection?.x !== undefined && selection.y !== undefined ? <span
              className="cvp-annotation-point" style={{ left: `${selection.x}%`, top: `${selection.y}%` }} /> : null}
          </div>
        ) : null}
      </div>
      {selection ? (
        <form className="cvp-comment" onSubmit={(event) => { event.preventDefault(); void send(); }}>
          <span className="cvp-comment-selection">{selection.label}</span>
          <input autoFocus aria-label="Describe the canvas change" placeholder="Describe the change"
            value={feedback} maxLength={4000} onChange={(event) => setFeedback(event.target.value)} />
          <button type="submit" className="rp-icon-btn" aria-label="Send canvas feedback" disabled={sending || !feedback.trim()}>
            <Send size={14} aria-hidden />
          </button>
        </form>
      ) : null}
      {error ? <p className="cvp-callout" role="alert">{error}</p> : null}
    </div>
  );
}
