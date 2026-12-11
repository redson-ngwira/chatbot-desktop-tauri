// Canvas annotate state machine: hover/select/note/batch/pins/send.
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { captureElementPng } from './canvasSnapshot.ts';
import {
  annotationFileSlug, elementTextPreview, labelForElement, pickCanvasTarget, relRect,
  formatCanvasAnnotationMessage, type AnnotationNote, type TargetRect,
} from './canvasAnnotate.ts';

interface TargetInfo {
  el: HTMLElement | null;
  label: string;
  rect: TargetRect;
  crop?: TargetRect;
}

interface Pin extends AnnotationNote {
  id: number;
  top: number;
  left: number;
  rect: TargetRect;
  attachmentId?: string;
}

export function useCanvasAnnotate({ file, onFeedback, onCaptureUpload }: {
  file: string;
  onFeedback?: (text: string, opts?: { attachmentIds?: string[] }) => Promise<void>;
  onCaptureUpload?: (blob: Blob, name: string) => Promise<string>;
}) {
  const [annotating, setAnnotating] = useState(false);
  const [hover, setHover] = useState<TargetInfo | null>(null);
  const [selected, setSelected] = useState<TargetInfo | null>(null);
  const [noteText, setNoteText] = useState('');
  const [batchOn, setBatchOn] = useState(false);
  const [pins, setPins] = useState<Pin[]>([]);
  const [dragArea, setDragArea] = useState<TargetRect | null>(null);
  const [paging, setPaging] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const contentRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; y: number; el: HTMLElement | null } | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const pinSeqRef = useRef(0);

  const contentRectOf = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const content = contentRef.current;
    if (!content) return null;
    const rect = content.getBoundingClientRect();
    return { x: clientX - rect.left + content.scrollLeft, y: clientY - rect.top + content.scrollTop };
  };

  const targetAt = (clientX: number, clientY: number): TargetInfo | null => {
    const content = contentRef.current;
    if (!content) return null;
    // Elements under the point, deepest first, skipping annotate UI.
    const stack = document.elementsFromPoint(clientX, clientY);
    for (const node of stack) {
      if (!(node instanceof HTMLElement) || node.closest('.cvp-annotate-ui')) continue;
      if (!content.contains(node)) continue;
      const el = pickCanvasTarget(node);
      if (!el || el === content) return null;
      return { el, label: labelForElement(el), rect: relRect(el, content) };
    }
    return null;
  };

  const refreshHoverRect = () => {
    const content = contentRef.current;
    setHover((prev) => {
      if (!prev?.el || !content) return prev;
      return { ...prev, rect: relRect(prev.el, content) };
    });
    setSelected((prev) => {
      if (!prev?.el || !content) return prev;
      return { ...prev, rect: relRect(prev.el, content) };
    });
  };

  useEffect(() => {
    if (!annotating) return;
    const onScroll = () => refreshHoverRect();
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annotating]);

  useEffect(() => {
    if (!annotating) return;
    const isTyping = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      if (e.code === 'Space') { setPaging(true); e.preventDefault(); return; }
      if (e.key === 'Escape') {
        if (selected) { setSelected(null); setNoteText(''); }
        else setAnnotating(false);
        return;
      }
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const current = selected ?? hover;
      if (!current?.el) return;
      e.preventDefault();
      const content = contentRef.current;
      if (!content) return;
      let next: HTMLElement | null = null;
      if (e.key === 'ArrowUp') {
        next = current.el.parentElement;
        while (next && (next === content || next.closest('.cvp-annotate-ui'))) next = next.parentElement;
      } else {
        const point = lastPointRef.current;
        const found = point ? document.elementFromPoint(point.x, point.y) : null;
        next = found instanceof HTMLElement && current.el.contains(found)
          ? pickCanvasTarget(found) : current.el.firstElementChild instanceof HTMLElement
            ? current.el.firstElementChild : null;
      }
      if (next && next !== content) {
        const info = { el: next, label: labelForElement(next), rect: relRect(next, content) };
        if (selected) setSelected(info); else setHover(info);
      }
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') setPaging(false); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [annotating, hover, selected]);

  function onMove(event: MouseEvent<HTMLDivElement>) {
    lastPointRef.current = { x: event.clientX, y: event.clientY };
    if (!annotating || paging) return;
    const start = dragStartRef.current;
    const point = contentRectOf(event.clientX, event.clientY);
    if (start && point) {
      setDragArea({
        left: Math.min(start.x, point.x), top: Math.min(start.y, point.y),
        width: Math.abs(point.x - start.x), height: Math.abs(point.y - start.y),
      });
      return;
    }
    const target = targetAt(event.clientX, event.clientY);
    setHover((prev) => (prev?.el === target?.el ? prev : target));
  }

  function onDown(event: MouseEvent<HTMLDivElement>) {
    if (!annotating || paging || event.button !== 0) return;
    const point = contentRectOf(event.clientX, event.clientY);
    if (!point) return;
    dragStartRef.current = { ...point, el: targetAt(event.clientX, event.clientY)?.el ?? null };
  }

  function onUp(event: MouseEvent<HTMLDivElement>) {
    if (!annotating || paging) { dragStartRef.current = null; return; }
    const start = dragStartRef.current;
    dragStartRef.current = null;
    const area = dragArea;
    setDragArea(null);
    if (!start || !area) return;
    const content = contentRef.current;
    if (!content) return;
    if (area.width > 6 || area.height > 6) {
      // Area selection: common ancestor of the start/end elements.
      const end = targetAt(event.clientX, event.clientY)?.el;
      let common = start.el;
      if (start.el && end) {
        let cursor: HTMLElement | null = end;
        while (cursor && cursor !== start.el) {
          if (start.el.contains(cursor)) { common = cursor; break; }
          cursor = cursor.parentElement;
        }
        if (common === start.el) common = start.el;
      }
      const host = common ?? content;
      const hostRect = relRect(host, content);
      const crop: TargetRect = {
        left: Math.max(0, area.left - hostRect.left),
        top: Math.max(0, area.top - hostRect.top),
        width: Math.min(area.width, hostRect.width),
        height: Math.min(area.height, hostRect.height),
      };
      setSelected({ el: host, label: `Area · ${host.tagName.toLowerCase()}`, rect: hostRect, crop });
      return;
    }
    const clicked = targetAt(event.clientX, event.clientY) ?? hover;
    if (clicked) setSelected(clicked);
  }

  async function captureFor(target: TargetInfo, label: string): Promise<string | undefined> {
    if (!onCaptureUpload || !target.el || target.el.tagName === 'IFRAME') return undefined;
    try {
      const blob = await captureElementPng(target.el, target.crop
        ? { x: target.crop.left, y: target.crop.top, width: target.crop.width, height: target.crop.height }
        : undefined);
      if (!blob) return undefined;
      return await onCaptureUpload(blob, `annotation-${annotationFileSlug(label)}.png`);
    } catch {
      return undefined;
    }
  }

  function noteFrom(target: TargetInfo): AnnotationNote {
    return {
      label: target.label,
      comment: noteText.trim(),
      kind: target.crop ? 'area' : 'element',
      textPreview: target.el ? elementTextPreview(target.el) : undefined,
      width: target.rect.width,
      height: target.rect.height,
    };
  }

  async function submitNote(): Promise<void> {
    if (!selected || !noteText.trim() || !onFeedback || sending) return;
    setSending(true); setError('');
    try {
      const note = noteFrom(selected);
      const attachmentId = await captureFor(selected, selected.label);
      if (batchOn) {
        pinSeqRef.current += 1;
        setPins((prev) => [...prev, {
          ...note, id: pinSeqRef.current, top: selected.rect.top, left: selected.rect.left,
          rect: selected.rect, attachmentId,
        }]);
      } else {
        await onFeedback(formatCanvasAnnotationMessage(file, [note], !!attachmentId), {
          attachmentIds: attachmentId ? [attachmentId] : undefined,
        });
      }
      setSelected(null); setNoteText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  async function sendPins(): Promise<void> {
    if (pins.length === 0 || !onFeedback || sending) return;
    setSending(true); setError('');
    try {
      const ids = pins.map((pin) => pin.attachmentId).filter((id): id is string => !!id);
      await onFeedback(formatCanvasAnnotationMessage(file, pins, ids.length > 0), {
        attachmentIds: ids.length > 0 ? ids : undefined,
      });
      setPins([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  function toggleAnnotate(): void {
    setAnnotating((value) => !value);
    setHover(null); setSelected(null); setDragArea(null); setNoteText('');
  }

  return {
    annotating, hover, selected, noteText, setNoteText, batchOn, setBatchOn, pins, dragArea,
    paging, sending, error, contentRef, onMove, onDown, onUp, submitNote, sendPins, setPins,
    toggleAnnotate, setSelected,
  };
}
