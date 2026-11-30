import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { configureClient, configureMapTiles } from '@workspace/chat-ui';
import DesktopApp from './app/DesktopApp';
import { tauriRuntime } from './runtime';
import '@workspace/chat-ui/styles.css';
import './styles.css';

// The shared interface asks its host for transport and file persistence. In the
// website those are Next.js Route Handlers; here Rust implements the same seam.
configureClient(tauriRuntime);

const tileURL = import.meta.env.VITE_MAP_TILE_URL;
if (tileURL) {
  configureMapTiles({ url: tileURL, attribution: import.meta.env.VITE_MAP_ATTRIBUTION || '' });
}

const root = document.getElementById('root');
if (!root) throw new Error('Redchats could not find the app root.');
createRoot(root).render(
  <StrictMode>
    <DesktopApp />
  </StrictMode>,
);
