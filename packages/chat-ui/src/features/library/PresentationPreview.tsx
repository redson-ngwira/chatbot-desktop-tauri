import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react';
import './presentation-preview.css';

type SlideLine = {
  text: string;
  color?: string;
  points: number;
  bold?: boolean;
  bullet?: boolean;
  code?: boolean;
};

export type Slide = {
  title: string;
  lines: string[];
  notes?: string;
  canvas?: {
    width: number;
    height: number;
    background?: string;
    elements: {
      x: number;
      y: number;
      width: number;
      height: number;
      fill?: string;
      center?: boolean;
      lines?: SlideLine[];
      image?: string;
      alt?: string;
      shape?: 'ellipse' | 'roundRect';
    }[];
  };
};

export function SlideSurface({ slide, thumbnail = false }: { slide: Slide; thumbnail?: boolean }) {
  const canvas = slide.canvas;
  if (!canvas?.elements.length) {
    return (
      <div className="deck-surface deck-fallback">
        <strong>{slide.title}</strong>
        {!thumbnail && slide.lines.map((line, index) => <p key={index}>{line}</p>)}
      </div>
    );
  }
  return (
    <div
      className="deck-surface"
      style={{ aspectRatio: canvas.width / canvas.height, backgroundColor: canvas.background }}
    >
      {canvas.elements.map((element, index) => {
        const style = {
          left: (element.x / canvas.width) * 100 + '%',
          top: (element.y / canvas.height) * 100 + '%',
          width: (element.width / canvas.width) * 100 + '%',
          height: (element.height / canvas.height) * 100 + '%',
          backgroundColor: element.fill,
        };
        return element.image ? (
          <img
            className="deck-element deck-picture"
            style={style}
            key={index}
            src={element.image}
            alt={thumbnail ? '' : (element.alt ?? '')}
          />
        ) : (
          <div
            className="deck-element"
            style={style}
            key={index}
            data-shape={element.shape}
            data-center={element.center || undefined}
          >
            {element.lines?.map((line, i) => (
              <span
                key={i}
                className={line.code ? 'deck-code' : undefined}
                style={{
                  color: line.color,
                  fontWeight: line.bold ? 700 : 400,
                  fontSize: (100 * line.points * 12700) / canvas.width + 'cqw',
                }}
              >
                {line.bullet && '• '}
                {line.text}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export default function PresentationPreview({ slides }: { slides: readonly Slide[] }) {
  const [active, setActive] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const selectedThumbnail = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const item = selectedThumbnail.current;
    const rail = item?.parentElement;
    if (!item || !rail) return;
    const frame = rail.getBoundingClientRect();
    const tile = item.getBoundingClientRect();
    const top =
      tile.bottom > frame.bottom ? tile.bottom - frame.bottom : Math.min(0, tile.top - frame.top);
    const left =
      tile.right > frame.right ? tile.right - frame.right : Math.min(0, tile.left - frame.left);
    rail.scrollBy({ top, left });
  }, [active]);
  const current = Math.min(active, slides.length - 1);
  if (current < 0) return <p>This file has no slides to preview.</p>;
  const move = (step: number) =>
    setActive((index) => Math.max(0, Math.min(slides.length - 1, index + step)));
  const open = () => {
    dialog.current?.showModal();
    setPresenting(true);
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      move(event.key === 'ArrowLeft' ? -1 : 1);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      setActive(event.key === 'Home' ? 0 : slides.length - 1);
    }
  };
  const controls = (
    <div className="deck-navigation">
      <button
        type="button"
        className="icon-button"
        aria-label="Previous slide"
        disabled={current === 0}
        onClick={() => move(-1)}
      >
        <ChevronLeft size={18} />
      </button>
      <span aria-live="polite">
        Slide {current + 1} of {slides.length}
      </span>
      <button
        type="button"
        className="icon-button"
        aria-label="Next slide"
        disabled={current === slides.length - 1}
        onClick={() => move(1)}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
  return (
    <section className="deck-viewer" aria-label="PowerPoint preview" onKeyDown={keys}>
      <div className="deck-toolbar">
        {controls}
        <button type="button" className="secondary-button" onClick={open}>
          <Play size={15} /> Present
        </button>
      </div>
      <div className="deck-workspace">
        <nav className="deck-thumbnails" aria-label="Slides">
          {slides.map((slide, index) => (
            <button
              type="button"
              key={index}
              ref={index === current ? selectedThumbnail : undefined}
              aria-current={index === current ? 'page' : undefined}
              aria-label={'Slide ' + (index + 1) + (slide.title ? ', ' + slide.title : '')}
              onClick={() => setActive(index)}
            >
              <div aria-hidden="true">
                <SlideSurface slide={slide} thumbnail />
              </div>
              <span aria-hidden="true">{index + 1}</span>
            </button>
          ))}
        </nav>
        <div className="deck-stage" aria-label={slides[current].title || 'Current slide'}>
          <SlideSurface slide={slides[current]} />
        </div>
      </div>
      <dialog
        ref={dialog}
        className="deck-presentation"
        aria-label="Slide presentation"
        onClose={() => setPresenting(false)}
      >
        {presenting && (
          <>
            <div className="deck-toolbar">
              {controls}
              <button
                type="button"
                className="icon-button"
                aria-label="Exit presentation"
                onClick={() => dialog.current?.close()}
              >
                <X size={20} />
              </button>
            </div>
            <div className="deck-presentation-stage">
              <SlideSurface slide={slides[current]} />
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}
