import { publicURL } from './presentation/common';
export interface MapTileConfig {
  url: string;
  attribution: string;
}
let config: MapTileConfig | undefined = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap contributors',
};
// Host configuration is separate from model-created map data. No server secret belongs here.
export function configureMapTiles(next: MapTileConfig) {
  if (
    !publicURL(next.url) ||
    !['{z}', '{x}', '{y}'].every((token) => next.url.includes(token)) ||
    next.attribution.length < 1 ||
    next.attribution.length > 500
  ) {
    config = undefined;
    return false;
  }
  config = { ...next };
  return true;
}
export function mapTiles(): MapTileConfig | undefined {
  return config ? { ...config } : undefined;
}
