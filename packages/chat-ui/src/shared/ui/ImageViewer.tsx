import { useMemo } from 'react';
import Lightbox from 'yet-another-react-lightbox';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import Download from 'yet-another-react-lightbox/plugins/download';
import { Download as DownloadIcon, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { Attachment, ImageGeneration } from '../types';
import DownloadLink from './DownloadLink';
import 'yet-another-react-lightbox/styles.css';
import './image-viewer.css';

export default function ImageViewer({
  file,
  src,
  generation,
  width,
  height,
  close,
}: {
  file: Attachment;
  src: string;
  generation?: ImageGeneration | null;
  width: number;
  height: number;
  close: () => void;
}) {
  const slides = useMemo(
    () => [
      {
        src,
        alt: generation?.prompt?.slice(0, 240) || file.name,
        ...(width && height ? { width, height } : {}),
      },
    ],
    [src, generation?.prompt, width, height],
  );
  const reduced =
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <Lightbox
      open
      close={close}
      slides={slides}
      plugins={[Zoom, Download]}
      className="generated-image-viewer"
      controller={{ closeOnBackdropClick: true }}
      carousel={{ finite: true, preload: 0, padding: 40 }}
      animation={reduced ? { fade: 0, swipe: 0, zoom: 0 } : undefined}
      zoom={{ maxZoomPixelRatio: 3 }}
      render={{
        buttonPrev: () => null,
        buttonNext: () => null,
        iconClose: () => <X size={22} />,
        iconZoomIn: () => <ZoomIn size={22} />,
        iconZoomOut: () => <ZoomOut size={22} />,
        buttonDownload: () => (
          <DownloadLink
            className="yarl__button"
            href={`/api/uploads/${file.id}`}
            download={file.name}
            aria-label="Download image"
            title="Download image"
          >
            <DownloadIcon size={22} />
          </DownloadLink>
        ),
        slideFooter: () =>
          generation?.prompt ? (
            <details className="image-viewer-details">
              <summary>Image details{width && height ? ` · ${width} × ${height}` : ''}</summary>
              <p>{generation.prompt}</p>
            </details>
          ) : null,
      }}
    />
  );
}
