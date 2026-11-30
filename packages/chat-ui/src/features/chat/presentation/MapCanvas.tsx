import L from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import type { PlaceCard } from '../../../shared/lib/presentation';
import { mapTiles } from '../../../shared/lib/mapConfig';
import 'leaflet/dist/leaflet.css';
interface Props {
  center: [number, number];
  zoom: number;
  places: PlaceCard[];
  selected?: string;
  onSelect: (place: PlaceCard) => void;
}
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  );
export default function MapCanvas(props: Props) {
  const root = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    latest = useRef(props),
    [failed, setFailed] = useState(false);
  latest.current = props;
  useEffect(() => {
    if (!root.current) return;
    let board: L.Map | undefined,
      resize: ResizeObserver | undefined,
      tiles: L.TileLayer | undefined;
    try {
      const settings = mapTiles();
      if (!settings) {
        setFailed(true);
        return;
      }
      board = L.map(root.current, {
        center: latest.current.center,
        zoom: latest.current.zoom,
        scrollWheelZoom: false,
        worldCopyJump: true,
        attributionControl: true,
      });
      map.current = board;
      tiles = L.tileLayer(settings.url, {
        attribution: escape(settings.attribution),
        maxZoom: 18,
        referrerPolicy: 'strict-origin-when-cross-origin',
      }).addTo(board);
      board.attributionControl.setPrefix(
        new URL(settings.url).hostname === 'tile.openstreetmap.org'
          ? '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">Map data</a>'
          : false,
      );
      tiles.on('tileerror', () => setFailed(true));
      tiles.on('tileload', () => setFailed(false));
      if (typeof ResizeObserver !== 'undefined') {
        resize = new ResizeObserver(() => board?.invalidateSize({ pan: false }));
        resize.observe(root.current);
      }
    } catch {
      setFailed(true);
    }
    return () => {
      resize?.disconnect();
      board?.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const board = map.current;
    if (!board) return;
    const group = L.featureGroup().addTo(board);
    for (const [i, place] of props.places.entries()) {
      const marker = L.marker(place.coordinates as [number, number], {
        title: place.title,
        keyboard: true,
        icon: L.divIcon({
          className: `place-map-marker ${props.selected === place.id ? 'selected' : ''}`,
          html: `<span>${i + 1}</span>`,
          iconSize: [30, 30],
          iconAnchor: [15, 30],
        }),
      }).addTo(group);
      const label = document.createElement('span');
      label.textContent = place.title;
      marker.bindTooltip(label);
      marker.on('click', () => latest.current.onSelect(place));
    }
    return () => {
      if (map.current === board) group.remove();
    };
  }, [props.places, props.selected]);
  useEffect(() => {
    if (props.places.length > 1) {
      const bounds = L.latLngBounds(props.places.map((p) => p.coordinates as [number, number]));
      map.current?.fitBounds(bounds, { padding: [35, 35], maxZoom: 14 });
    }
  }, [props.places]);
  return (
    <div className="place-map-canvas">
      <div
        ref={root}
        className="leaflet-map-host"
        aria-label="Interactive map; use arrow keys to pan and plus/minus to zoom"
      />
      {failed && (
        <p className="map-load-message" role="status">
          Some map tiles could not load. Place cards and directions remain available.
        </p>
      )}
    </div>
  );
}
