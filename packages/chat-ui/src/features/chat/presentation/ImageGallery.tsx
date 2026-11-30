import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Images } from 'lucide-react';
import type { PresentationImage } from '../../../shared/lib/presentation';
import { publicURL } from '../../../shared/lib/presentation/common';
import Modal from '../../../shared/ui/Modal';
import { dismissDetail as closeDetail } from '../details/store';
import './search-gallery.css';

function sourceDomain(url: string) {
  return publicURL(url) ? new URL(url).hostname.replace(/^www\./, '') : '';
}

export function SearchImage({ image, onOpen }: { image: PresentationImage; onOpen: () => void }) {
  const source = sourceDomain(image.sourceUrl);
  const [loaded, setLoaded] = useState(false),
    [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      className={`visual-image ${loaded ? 'loaded' : ''}`}
      onClick={onOpen}
      aria-label={`View image: ${image.title}`}
    >
      {source && loaded && !failed && <span className="image-source-badge">{source}</span>}
      {failed ? (
        <span>Image unavailable. Open to view its source.</span>
      ) : (
        <img
          src={image.url}
          alt={image.title}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setFailed(true);
            setLoaded(true);
          }}
        />
      )}
    </button>
  );
}
export default function ImageGallery({
  images,
  title,
  compact = false,
  layout = 'mosaic',
}: {
  images: PresentationImage[];
  title: string;
  compact?: boolean;
  layout?: 'mosaic' | 'grid' | 'strip';
}) {
  const [index, setIndex] = useState<number | null>(null);
  const open = (position: number) => {
    closeDetail();
    setIndex(position);
  };
  const navigate = (direction: number) =>
    setIndex((current) =>
      current === null ? null : (current + direction + images.length) % images.length,
    );
  useEffect(() => {
    if (index === null || images.length < 2) return;
    const key = (event: KeyboardEvent) => {
      if (
        !event.defaultPrevented &&
        !event.isComposing &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
      ) {
        event.preventDefault();
        navigate(event.key === 'ArrowLeft' ? -1 : 1);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [index, images.length]);
  if (!images.length) return null;
  const image = index === null ? null : images[index];
  const strip = layout === 'strip';
  const gallery = (
    <div
      className={`visual-gallery ${layout === 'grid' ? 'captioned-grid' : ''} ${strip ? 'search-image-strip' : ''} ${compact ? 'compact' : ''} ${images.length === 1 ? 'single' : images.length === 2 ? 'two' : ''}`}
      role="group"
      aria-label={title}
    >
      {(layout === 'grid' ? images : images.slice(0, 3)).map((item, i) => (
        <div className="gallery-tile" key={item.id}>
          <SearchImage key={item.url} image={item} onOpen={() => open(i)} />
          {layout === 'grid' && <p className="gallery-caption">{item.title}</p>}
          {layout === 'mosaic' && i === 2 && images.length > 3 && (
            <span className="gallery-count" aria-hidden="true">
              <Images size={12} />
              {images.length}
            </span>
          )}
        </div>
      ))}
    </div>
  );
  return (
    <>
      {strip ? (
        <section className="response-image-section" aria-label={title}>
          <div className="response-image-heading">
            <span>
              <Images size={15} aria-hidden="true" /> {title}
            </span>
            {images.length > 1 && (
              <button type="button" onClick={() => open(0)}>
                View all {images.length} images
              </button>
            )}
          </div>
          {gallery}
        </section>
      ) : (
        gallery
      )}
      {image && (
        <Modal
          title={strip ? title : image.title}
          onClose={() => setIndex(null)}
          wide
          className={strip ? 'search-gallery-dialog' : undefined}
        >
          <div className="gallery-lightbox">
            <GalleryPreview key={image.url} image={image} />
            {strip && (
              <p className="gallery-image-title" aria-live="polite">
                {image.title}
              </p>
            )}
            {(image.attribution || image.license) && (
              <p className="gallery-credit">
                {[image.attribution, image.license].filter(Boolean).join(' · ')}
              </p>
            )}
            <div className="gallery-navigation">
              <button
                type="button"
                className="icon-button"
                aria-label="Previous image"
                disabled={images.length === 1}
                onClick={() => navigate(-1)}
              >
                <ChevronLeft size={20} />
              </button>
              <span>
                {index! + 1} of {images.length}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label="Next image"
                disabled={images.length === 1}
                onClick={() => navigate(1)}
              >
                <ChevronRight size={20} />
              </button>
              {sourceDomain(image.sourceUrl) && (
                <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer">
                  {strip ? sourceDomain(image.sourceUrl) : 'View source'}
                  <ExternalLink size={14} />
                </a>
              )}
            </div>
            {strip && images.length > 1 && (
              <div className="gallery-thumbnail-strip" role="group" aria-label="All search images">
                {images.map((item, i) => (
                  <button
                    type="button"
                    key={item.id}
                    aria-label={`Image ${i + 1}: ${item.title}`}
                    aria-current={index === i ? 'true' : undefined}
                    onClick={() => setIndex(i)}
                  >
                    <img
                      src={item.url}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

function GalleryPreview({ image }: { image: PresentationImage }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <p className="gallery-preview-error">The image couldn’t load.</p>
  ) : (
    <img
      src={image.url}
      alt={image.title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
