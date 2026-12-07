// Media card (A-08/A-20): typed media refs only — tool-returned
// files via session media refs, never faked cards from text and
// never base64 in a text field. Completed images are HELD until
// turn end, then placed after the answer (activity stays
// in-stream). Video/audio carry NATIVE HTML controls on this card
// itself; the shared Library viewer is only an additional Open
// target once synced. Image addresses pass the A-21(b) allowlist
// or render the text placeholder.

import { VERSION_REGIME_WORDING } from './ArtifactRegistry.ts';
import {
  formatByteSize, hasTypedMediaRef, mediaDisplayName, mediaPlacement, mediaVersionRegime,
  resolveMediaSrc, type MediaRef,
} from './mediaModel.ts';
import './artifacts.css';

export interface MediaArtifactProps {
  media: MediaRef;
  /** False while the turn runs: images hold as activity until turn end. */
  turnEnded?: boolean;
  onOpenFile?(path: string): void;
  onOpenExternal?(src: string): void;
}

function factsLine(media: MediaRef): string {
  const parts: string[] = [media.mime];
  if (media.width !== undefined && media.height !== undefined) parts.push(`${media.width}×${media.height}`);
  if (media.durationSec !== undefined) parts.push(`${media.durationSec} s`);
  parts.push(formatByteSize(media.byteSize));
  return parts.join(' · ');
}

export function MediaArtifact(props: MediaArtifactProps) {
  const media = props.media;
  const name = mediaDisplayName(media);

  if (!hasTypedMediaRef(media)) {
    return (
      <div className="cm-art-media cm-art-media--missing">
        <p className="cm-art-note" role="status">
          No typed media reference (upload id, path, or URL) — a media card is never faked from text.
        </p>
      </div>
    );
  }

  // A-20: a held image renders as in-stream activity only; the
  // deliverable (thumbnail) lands after the turn's answer.
  if (mediaPlacement(media, props.turnEnded) === 'held-activity') {
    return (
      <p className="cm-art-media-held" role="status">
        Viewed {name} — held until turn end, then placed after the answer.
      </p>
    );
  }

  const resolved = resolveMediaSrc(media);
  const src = resolved.src;

  return (
    <div className="cm-art-media">
      {media.kind === 'image' ? (
        src !== undefined ? (
          <img className="cm-art-media-img" src={src} alt={name} loading="lazy" />
        ) : (
          <p className="cm-art-media-placeholder" role="status">{resolved.placeholder}</p>
        )
      ) : null}

      {/* Native controls live on THIS card (A-20): never delegated-only to a viewer. */}
      {media.kind === 'video' ? (
        <video className="cm-art-media-video" controls preload="metadata"
          src={src} aria-label={`Video: ${name}`}>
          <p>Video “{name}” — {resolved.placeholder ?? 'open it through the files seam.'}</p>
        </video>
      ) : null}
      {media.kind === 'audio' ? (
        <audio className="cm-art-media-audio" controls preload="metadata"
          src={src} aria-label={`Audio: ${name}`}>
          <p>Audio “{name}” — {resolved.placeholder ?? 'open it through the files seam.'}</p>
        </audio>
      ) : null}
      {media.kind === 'file' ? (
        <p className="cm-art-note">
          File deliverable — opened or downloaded through the files seam, never inline-executed.
        </p>
      ) : null}

      <p className="cm-art-media-facts">{factsLine(media)}</p>
      <p className="cm-art-note">This media {VERSION_REGIME_WORDING[mediaVersionRegime(media)]}.</p>
      {media.kind !== 'image' && resolved.placeholder !== undefined && media.kind !== 'file' ? (
        <p className="cm-art-note">{resolved.placeholder}</p>
      ) : null}
      {media.spillPath !== undefined && media.spillPath !== '' ? (
        <p className="cm-art-note">Spill locator: {media.spillPath}</p>
      ) : null}

      <div className="cm-art-actions">
        {media.path !== undefined && media.path !== '' ? (
          <button type="button" className="cm-art-btn" disabled={props.onOpenFile === undefined}
            title={props.onOpenFile === undefined ? 'Files seam not wired in this host.' : `Open ${media.path}`}
            onClick={() => props.onOpenFile?.(media.path as string)}>
            Open via files
          </button>
        ) : null}
        {src !== undefined ? (
          <button type="button" className="cm-art-btn" disabled={props.onOpenExternal === undefined}
            title={props.onOpenExternal === undefined
              ? 'External open seam not wired; the native controls above play this address where allowed.'
              : `Open ${src} externally`}
            onClick={() => props.onOpenExternal?.(src)}>
            Open externally
          </button>
        ) : null}
      </div>
      {media.kind === 'video' || media.kind === 'audio' ? (
        <p className="cm-art-note">
          The shared Library viewer is an additional Open target once synced — these native controls are the card&apos;s own.
        </p>
      ) : null}
    </div>
  );
}
