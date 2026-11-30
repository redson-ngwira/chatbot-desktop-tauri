import { useContext, useEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { ThumbnailCache } from './ThumbnailCache';
import { thumbnailBlob } from './thumbnailQueue';
export default function LibraryThumbnail({ id, name }: { id: string; name: string }) {
  const cache = useContext(ThumbnailCache);
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setURL] = useState('');
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!root.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setVisible(entries.some((e) => e.isIntersecting));
      },
      { rootMargin: '160px' },
    );
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) {
      setURL('');
      setError(false);
      return;
    }
    const abort = new AbortController();
    let value = '';
    setError(false);
    setURL('');
    const cached = cache?.get(id);
    void (cached ? Promise.resolve(cached) : thumbnailBlob(id, abort.signal))
      .then((blob) => {
        if (abort.signal.aborted) return;
        cache?.put(id, blob);
        value = URL.createObjectURL(blob);
        setURL(value);
      })
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => {
      abort.abort();
      if (value) URL.revokeObjectURL(value);
    };
  }, [visible, id, retry, cache]);
  return (
    <div className="library-thumbnail" ref={root}>
      {url ? (
        <img src={url} alt={name} loading="lazy" decoding="async" />
      ) : error ? (
        <span>
          <ImageOff size={24} />
          <span>Preview unavailable</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRetry((v) => v + 1);
            }}
          >
            Retry preview
          </button>
        </span>
      ) : (
        <span className="thumbnail-placeholder" aria-label="Loading image preview" />
      )}
    </div>
  );
}
