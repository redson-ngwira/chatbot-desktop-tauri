import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, Eraser, Maximize2, MessageSquare, PenLine, Scissors, X } from 'lucide-react';
import { clientFetch } from '../../shared/lib/client';
import type { Attachment } from '../../shared/types';

type Mode = 'none' | 'markup' | 'erase' | 'draw' | 'comment' | 'resize';
type Shape = { x: number; y: number; w: number; h: number };
type Comment = { id: string; body: string; createdAt: number };

export default function ImageTools({
  fileId,
  url,
  onEdited,
  onError,
}: {
  fileId: string;
  url: string;
  onEdited: (id: string) => void;
  onError: (message: string) => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [mode, setMode] = useState<Mode>('none');
  const [shape, setShape] = useState<Shape | null>(null);
  const [points, setPoints] = useState<{ x: number; y: number }[]>([]);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [text, setText] = useState('');
  const [comments, setComments] = useState<Comment[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode !== 'comment') return;
    void clientFetch(`/api/uploads/${encodeURIComponent(fileId)}/comments`)
      .then((response) => (response.ok ? response.json() : Promise.resolve({ comments: [] })))
      .then((body: { comments?: Comment[] }) => setComments(body.comments ?? []))
      .catch(() => setComments([]));
  }, [fileId, mode]);

  function point(event: PointerEvent<HTMLDivElement>) {
    const element = image.current;
    if (!element) return { x: 0, y: 0 };
    const bounds = element.getBoundingClientRect();
    const scaleX = element.naturalWidth / Math.max(1, bounds.width);
    const scaleY = element.naturalHeight / Math.max(1, bounds.height);
    return {
      x: Math.round((event.clientX - bounds.left) * scaleX),
      y: Math.round((event.clientY - bounds.top) * scaleY),
    };
  }

  async function apply(request: Record<string, unknown>) {
    setBusy(true);
    try {
      const response = await clientFetch(`/api/uploads/${encodeURIComponent(fileId)}/edit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      const body = (await response.json().catch(() => ({}))) as Attachment & { error?: string };
      if (!response.ok) throw new Error(body.error || 'Could not edit this image.');
      if (!body.id) throw new Error('The edited image did not return an id.');
      onEdited(body.id);
      setMode('none');
      setShape(null);
      setPoints([]);
    } catch (failure) {
      onError(failure instanceof Error ? failure.message : 'Could not edit this image.');
    } finally {
      setBusy(false);
    }
  }

  async function addComment() {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    try {
      const response = await clientFetch(`/api/uploads/${encodeURIComponent(fileId)}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: body }),
      });
      const created = (await response.json().catch(() => ({}))) as Comment & { error?: string };
      if (!response.ok) throw new Error(created.error || 'Could not add the comment.');
      setComments((previous) => [...previous, created]);
      setText('');
    } catch (failure) {
      onError(failure instanceof Error ? failure.message : 'Could not add the comment.');
    } finally {
      setBusy(false);
    }
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    const end = point(event);
    const origin = start.current;
    start.current = null;
    if (mode === 'draw') {
      if (points.length > 1) void apply({ op: 'draw', points, color: 'red' });
      return;
    }
    const region = {
      x: Math.min(origin.x, end.x),
      y: Math.min(origin.y, end.y),
      w: Math.abs(end.x - origin.x),
      h: Math.abs(end.y - origin.y),
    };
    if (region.w < 2 || region.h < 2) return;
    void apply({
      op: mode === 'erase' ? 'erase' : 'markup',
      rect: region,
      color: mode === 'erase' ? 'white' : 'red',
    });
  }

  const selecting = mode === 'markup' || mode === 'erase' || mode === 'draw';

  return (
    <div className="viewer-image-wrap">
      <div
        className={`viewer-image-surface${selecting ? ' is-selecting' : ''}`}
        onPointerDown={(event) => {
          if (!selecting || busy) return;
          const current = point(event);
          start.current = current;
          setShape({ x: current.x, y: current.y, w: 0, h: 0 });
          if (mode === 'draw') setPoints([current]);
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!start.current) return;
          const current = point(event);
          if (mode === 'draw') setPoints((previous) => [...previous, current]);
          else
            setShape({
              x: Math.min(start.current.x, current.x),
              y: Math.min(start.current.y, current.y),
              w: Math.abs(current.x - start.current.x),
              h: Math.abs(current.y - start.current.y),
            });
        }}
        onPointerUp={finish}
      >
        <img ref={image} className="viewer-image" src={url} alt="" />
        {shape && selecting && mode !== 'draw' && (
          <span
            className={`viewer-selection viewer-selection-${mode}`}
            style={{
              left: `${(shape.x / Math.max(1, image.current?.naturalWidth || 1)) * 100}%`,
              top: `${(shape.y / Math.max(1, image.current?.naturalHeight || 1)) * 100}%`,
              width: `${(shape.w / Math.max(1, image.current?.naturalWidth || 1)) * 100}%`,
              height: `${(shape.h / Math.max(1, image.current?.naturalHeight || 1)) * 100}%`,
            }}
          />
        )}
      </div>
      <div className="viewer-image-tools">
        <button
          className={mode === 'draw' ? 'is-active' : ''}
          disabled={busy}
          onClick={() => setMode(mode === 'draw' ? 'none' : 'draw')}
        >
          <PenLine size={14} /> Markup
        </button>
        <button
          className={mode === 'comment' ? 'is-active' : ''}
          disabled={busy}
          onClick={() => setMode(mode === 'comment' ? 'none' : 'comment')}
        >
          <MessageSquare size={14} /> Comment
        </button>
        <button disabled={busy} onClick={() => void apply({ op: 'remove-bg' })}>
          <Scissors size={14} /> Remove BG
        </button>
        <button
          className={mode === 'erase' ? 'is-active' : ''}
          disabled={busy}
          onClick={() => setMode(mode === 'erase' ? 'none' : 'erase')}
        >
          <Eraser size={14} /> Erase
        </button>
        <button
          className={mode === 'resize' ? 'is-active' : ''}
          disabled={busy}
          onClick={() => {
            setMode(mode === 'resize' ? 'none' : 'resize');
            setWidth(image.current?.naturalWidth ?? 0);
            setHeight(image.current?.naturalHeight ?? 0);
          }}
        >
          <Maximize2 size={14} /> Resize
        </button>
      </div>
      {mode === 'comment' && (
        <div className="viewer-tool-panel">
          <div className="viewer-tool-row">
            <textarea
              aria-label="Comment"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Add a comment"
            />
            <button disabled={busy || !text.trim()} onClick={() => void addComment()}>
              <Check size={15} /> Add
            </button>
            <button onClick={() => setMode('none')} aria-label="Close comments"><X size={15} /></button>
          </div>
          <ul>
            {comments.map((comment) => (
              <li key={comment.id}>{comment.body}</li>
            ))}
            {!comments.length && <li>No comments yet.</li>}
          </ul>
        </div>
      )}
      {mode === 'resize' && (
        <form
          className="viewer-tool-panel viewer-tool-row"
          onSubmit={(event) => {
            event.preventDefault();
            void apply({ op: 'resize', width, height });
          }}
        >
          <label>Width <input type="number" min={1} max={4096} value={width} onChange={(event) => setWidth(Number(event.target.value))} /></label>
          <label>Height <input type="number" min={1} max={4096} value={height} onChange={(event) => setHeight(Number(event.target.value))} /></label>
          <button type="submit" disabled={busy || width < 1 || height < 1}>Resize</button>
          <button type="button" onClick={() => setMode('none')} aria-label="Close resize"><X size={15} /></button>
        </form>
      )}
      {selecting && (
        <p className="viewer-tool-hint">
          {mode === 'draw' ? 'Drag to draw on the image.' : 'Drag over the image to select an area.'}
        </p>
      )}
    </div>
  );
}
