import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { SlideSurface, type Slide } from '../library/PresentationPreview';

export default function SlideFilmstrip({
  slides,
  active,
  collapsed,
  onSelect,
  onToggle,
}: {
  slides: Slide[];
  active: number;
  collapsed: boolean;
  onSelect: (index: number) => void;
  onToggle: () => void;
}) {
  if (collapsed) {
    return (
      <aside className="viewer-filmstrip is-collapsed">
        <button onClick={onToggle} aria-label="Expand slide thumbnails" title="Expand">
          <PanelRightOpen size={16} />
        </button>
      </aside>
    );
  }
  return (
    <aside className="viewer-filmstrip">
      <div className="viewer-film-head">
        <span>{slides.length} slides</span>
        <button onClick={onToggle} aria-label="Collapse slide thumbnails" title="Collapse">
          <PanelRightClose size={15} />
        </button>
      </div>
      <div className="viewer-film-list">
        {slides.map((slide, index) => (
          <button
            key={index}
            className={active === index ? 'is-active' : ''}
            onClick={() => onSelect(index)}
            aria-label={`Slide ${index + 1}`}
          >
            <small>{index + 1}</small>
            <span className="viewer-film-thumb">
              <SlideSurface slide={slide} thumbnail />
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}
