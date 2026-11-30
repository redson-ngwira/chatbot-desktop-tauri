import { useEffect, useRef, useState, type RefObject } from 'react';

// File drops anywhere over the active chat use the same validated upload queue
// as the file picker and clipboard. Text/link dragging keeps browser behavior.
export function useFileDrop(
  form: RefObject<HTMLFormElement | null>,
  attach: (files: File[]) => Promise<void>,
  busy: boolean,
  onError: (message: string) => void,
) {
  const latest = useRef({ attach, busy, onError });
  latest.current = { attach, busy, onError };
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const area = form.current?.closest('main');
    if (!area) return;
    setRoot(area);
    const fileDrag = (event: DragEvent) =>
      !!event.dataTransfer &&
      (Array.from(event.dataTransfer.types).includes('Files') ||
        Array.from(event.dataTransfer.items).some((item) => item.kind === 'file'));
    const inChat = (event: DragEvent) =>
      event.target instanceof Node &&
      area.contains(event.target) &&
      !document.querySelector('[aria-modal="true"]');
    const over = (event: DragEvent) => {
      if (!fileDrag(event)) return;
      event.preventDefault(); // Never navigate the current tab to a dropped file.
      const active = inChat(event);
      setDragging(active);
      if (event.dataTransfer)
        event.dataTransfer.dropEffect = active && !latest.current.busy ? 'copy' : 'none';
    };
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      if (!fileDrag(event)) return;
      event.preventDefault();
      setDragging(false);
      if (!inChat(event)) return;
      event.stopPropagation();
      if (latest.current.busy) {
        latest.current.onError('Wait for the current response to finish before adding files.');
        return;
      }
      const items = Array.from(event.dataTransfer?.items || []);
      if (items.some((item) => item.webkitGetAsEntry?.()?.isDirectory)) {
        latest.current.onError('Drop individual files. Folder uploads are not supported.');
        return;
      }
      const files = Array.from(event.dataTransfer?.files || []);
      if (!files.length) {
        latest.current.onError(
          'The browser did not provide any file data. Choose the files with + instead.',
        );
        return;
      }
      void latest.current.attach(files);
    };
    const reset = () => setDragging(false);
    document.addEventListener('dragover', over);
    document.addEventListener('dragleave', leave);
    document.addEventListener('drop', drop);
    window.addEventListener('dragend', reset);
    window.addEventListener('blur', reset);
    return () => {
      document.removeEventListener('dragover', over);
      document.removeEventListener('dragleave', leave);
      document.removeEventListener('drop', drop);
      window.removeEventListener('dragend', reset);
      window.removeEventListener('blur', reset);
    };
  }, [form]);
  return { root, dragging };
}
