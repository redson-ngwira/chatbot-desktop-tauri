import { ExternalLink, MapPin, Star } from 'lucide-react';
import type { PlaceCard } from '../../../shared/lib/presentation';
export function directionsURL(place: PlaceCard) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place.coordinates.join(','))}`;
}
export default function PlaceDetails({ place }: { place: PlaceCard }) {
  return (
    <>
      {place.thumbnail && (
        <img
          className="detail-hero"
          src={place.thumbnail}
          alt={place.title}
          referrerPolicy="no-referrer"
        />
      )}
      <h3>{place.title}</h3>
      {place.address && (
        <p>
          <MapPin size={14} />
          {place.address}
        </p>
      )}
      {place.rating && (
        <p className="place-rating">
          <Star size={15} />
          {place.rating.value} / {place.rating.best} · {place.rating.count.toLocaleString()} reviews
        </p>
      )}
      {place.description && <p>{place.description}</p>}
      <div className="detail-actions">
        <a
          className="detail-outbound"
          href={directionsURL(place)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Directions
          <ExternalLink size={14} />
        </a>
        <a
          className="detail-outbound"
          href={place.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          View source
          <ExternalLink size={14} />
        </a>
      </div>
      <p className="detail-meta">
        Search snapshot · {new Date(place.retrievedAt).toLocaleString()}. Current hours and
        availability were not verified.
      </p>
    </>
  );
}
