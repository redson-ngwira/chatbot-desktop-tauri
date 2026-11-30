import { useEffect, useState } from 'react';
import { ImageOff, RotateCcw } from 'lucide-react';
import type { ImageGeneration } from '../../../shared/types';

export default function ImagePlaceholder({
  generation,
  status,
  onRetry,
  disabled,
}: {
  generation?: ImageGeneration | null;
  status: 'streaming' | 'complete' | 'error' | 'stopped';
  onRetry?: () => void;
  disabled?: boolean;
}) {
  const [seconds, setSeconds] = useState(0);
  const startedAt = generation?.startedAt;
  const working = status === 'streaming';
  useEffect(() => {
    if (!working || !startedAt) return;
    const update = () => setSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [working, startedAt]);
  const label = working
    ? generation?.state === 'saving'
      ? 'Saving image'
      : 'Creating image'
    : status === 'stopped'
      ? 'Image generation stopped'
      : 'Image could not be created';
  return (
    <section
      className={`image-generation-placeholder ${working ? 'is-working' : 'is-interrupted'}`}
      aria-label="Image generation"
    >
      <div className="image-generation-heading">
        <span role="status">{label}</span>
        {working && !!startedAt && (
          <span className="image-generation-elapsed" aria-hidden="true">
            {seconds}s
          </span>
        )}
      </div>
      <div className="image-generation-canvas" aria-busy={working}>
        {working ? (
          <div className="image-generation-dots" aria-hidden="true" />
        ) : (
          <div className="image-generation-failure">
            <ImageOff size={25} strokeWidth={1.5} />
            <p>
              {generation?.error ||
                (status === 'stopped'
                  ? 'You can try again whenever you’re ready.'
                  : 'Please try again in a moment.')}
            </p>
            {onRetry && (
              <button type="button" className="image-retry" onClick={onRetry} disabled={disabled}>
                <RotateCcw size={15} />
                Try again
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
