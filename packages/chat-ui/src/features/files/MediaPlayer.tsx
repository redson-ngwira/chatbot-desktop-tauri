import { useState } from 'react';
import { isNativeClient } from '../../shared/lib/client';
import { useFileURL } from '../../shared/ui/PrivateMedia';
import './media-player.css';

type PlayerProps = {
  name: string;
  kind: 'audio' | 'video';
  path: string;
  localURL?: string;
  compact?: boolean;
};

/** Browsers seek directly against the authenticated upload route. Native
 * clients need a private blob, so don't fetch an entire thread on mount. */
export default function MediaPlayer(props: PlayerProps) {
  const [attempt, setAttempt] = useState(0);
  const [opened, setOpened] = useState(false);
  if (props.compact && isNativeClient() && !opened) {
    return (
      <button
        type="button"
        className="media-load"
        aria-label={`Load ${props.kind} preview for ${props.name}`}
        onClick={() => setOpened(true)}
      >
        Load {props.kind} preview
      </button>
    );
  }
  return (
    <Playback
      key={`${props.localURL || props.path}:${attempt}`}
      {...props}
      retry={() => setAttempt((value) => value + 1)}
    />
  );
}

function Playback({
  name,
  kind,
  path,
  localURL,
  compact,
  retry,
}: PlayerProps & { retry: () => void }) {
  const [failed, setFailed] = useState(false);
  const remote = useFileURL(localURL ? '' : path);
  const src = localURL || remote.url;
  if (failed || remote.error) {
    return (
      <div className="media-unavailable">
        <span role="status">
          {remote.error
            ? 'Could not load this file.'
            : `This ${kind} could not play on this device.`}
        </span>
        <button type="button" className="secondary-button" onClick={retry}>
          Retry preview
        </button>
      </div>
    );
  }
  if (!src) return <p role="status">Loading {kind}…</p>;
  const controls = {
    src,
    controls: true,
    'aria-label': name,
    onError: () => setFailed(true),
  };
  return (
    <div className="file-playback">
      {kind === 'video' ? (
        <video {...controls} playsInline preload={compact ? 'none' : 'metadata'} />
      ) : (
        <audio {...controls} preload="none" />
      )}
    </div>
  );
}
