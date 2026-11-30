import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ExternalLink, Maximize2, Star } from 'lucide-react';
import type { PresentationBlock, PlaceCard } from '../../../shared/lib/presentation';
import { openDetail } from '../details/store';
import { directionsURL } from '../details/PlaceDetails';
const MapCanvas = lazy(() => import('./MapCanvas'));
const noPlaces: PlaceCard[] = [];
export default function PlaceMap({ block }: { block: PresentationBlock }) {
  const root = useRef<HTMLElement>(null),
    [visible, setVisible] = useState(false),
    [selected, setSelected] = useState<string>(),
    [error, setError] = useState(''),
    places = block.places ?? noPlaces;
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    if (!('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const select = (place: PlaceCard) => {
    setSelected(place.id);
    if (document.fullscreenElement === root.current && document.exitFullscreen) {
      void document.exitFullscreen().then(
        () => openDetail({ kind: 'place', place }),
        () => setError('Exit fullscreen to view place details.'),
      );
    } else openDetail({ kind: 'place', place });
  };
  return (
    <section className="place-map" ref={root} aria-label={block.title}>
      <header>
        <h3>{block.title}</h3>
        <button
          type="button"
          className="icon-button"
          aria-label="Expand map"
          onClick={() => {
            if (!root.current?.requestFullscreen) {
              setError('Fullscreen is unavailable.');
              return;
            }
            void root.current
              .requestFullscreen()
              .catch(() => setError('Fullscreen is unavailable.'));
          }}
        >
          <Maximize2 size={16} />
        </button>
      </header>
      <div className="place-map-view">
        <Suspense
          fallback={
            <p className="field-help" role="status">
              Loading interactive map…
            </p>
          }
        >
          {visible && (
            <MapCanvas
              center={block.center as [number, number]}
              zoom={block.zoom ?? 5}
              places={places}
              selected={selected}
              onSelect={select}
            />
          )}
        </Suspense>
      </div>
      {!!places.length && (
        <ol className="place-map-cards">
          {places.map((place, index) => (
            <li key={place.id} className={selected === place.id ? 'selected' : ''}>
              <button type="button" onClick={() => select(place)}>
                {place.thumbnail && (
                  <img src={place.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" />
                )}
                <span>
                  <strong>
                    {index + 1}. {place.title}
                  </strong>
                  {place.rating && (
                    <small>
                      <Star size={12} />
                      {place.rating.value}/{place.rating.best} ·{' '}
                      {place.rating.count.toLocaleString()} reviews
                    </small>
                  )}
                  {place.address && <small>{place.address}</small>}
                </span>
              </button>
              <a href={directionsURL(place)} target="_blank" rel="noopener noreferrer">
                Directions
                <ExternalLink size={11} />
              </a>
            </li>
          ))}
        </ol>
      )}
      {error && (
        <p className="field-help" role="status">
          {error}
        </p>
      )}
      <p className="map-snapshot-note">
        {places.length
          ? 'Place details and ratings are a retrieved snapshot.'
          : 'Map view only; no place recommendations or live location are implied.'}
      </p>
    </section>
  );
}
