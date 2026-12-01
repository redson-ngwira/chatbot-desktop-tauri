import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import { SlideSurface, type Slide } from '../library/PresentationPreview';
import './present.css';

export default function PresentationOverlay({
  slides,
  start,
  notes,
  onClose,
}: {
  slides: Slide[];
  start: number;
  notes: boolean;
  onClose: () => void;
}) {
  const [page, setPage] = useState(start);
  const root = useRef<HTMLDivElement>(null);
  const current = Math.min(page, slides.length - 1);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') setPage((value) => Math.min(value + 1, slides.length - 1));
      if (event.key === 'ArrowLeft') setPage((value) => Math.max(value - 1, 0));
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [onClose, slides.length]);

  function fullscreen() {
    const element = root.current;
    if (!element) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void element.requestFullscreen?.();
  }

  const controls = (
    <div className="present-controls">
      <button aria-label="Previous slide" disabled={current === 0} onClick={() => setPage(current - 1)}>
        <ChevronLeft size={15} />
      </button>
      <span>
        {current + 1} of {slides.length}
      </span>
      <button aria-label="Next slide" disabled={current === slides.length - 1} onClick={() => setPage(current + 1)}>
        <ChevronRight size={15} />
      </button>
      <button aria-label="Toggle full screen" onClick={fullscreen}>
        <Maximize2 size={14} />
      </button>
      <button aria-label="Close presentation" onClick={onClose}>
        <X size={15} />
      </button>
    </div>
  );

  return (
    <div className={`present-overlay${notes ? ' with-notes' : ''}`} ref={root}>
      <button className="present-end" onClick={onClose}>
        End show
      </button>
      {notes ? (
        <>
          <div className="present-notes-layout">
            <section>
              <span className="present-label">Current slide</span>
              <div className="present-slide">
                <SlideSurface slide={slides[current]} />
              </div>
            </section>
            <section>
              <span className="present-label">Speaker notes</span>
              <p>{slides[current]?.notes || 'No speaker notes for this slide'}</p>
            </section>
          </div>
          <div className="present-thumbs">
            {slides.map((slide, index) => (
              <button key={index} className={current === index ? 'is-active' : ''} onClick={() => setPage(index)}>
                <SlideSurface slide={slide} thumbnail />
                <small>{index + 1}</small>
              </button>
            ))}
          </div>
          {controls}
        </>
      ) : (
        <>
          <div className="present-audience">
            <SlideSurface slide={slides[current]} />
          </div>
          {controls}
        </>
      )}
    </div>
  );
}
