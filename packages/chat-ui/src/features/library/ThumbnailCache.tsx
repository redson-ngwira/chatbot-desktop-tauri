import { createContext, useMemo, type ReactNode } from 'react';
type Cache = { get: (id: string) => Blob | undefined; put: (id: string, blob: Blob) => void };
export const ThumbnailCache = createContext<Cache | undefined>(undefined);
// A workspace owns this cache. It disappears on close/account change and keeps
// compressed thumbnails only; offscreen components release their object URLs.
export function ThumbnailCacheProvider({ children }: { children: ReactNode }) {
  const cache = useMemo<Cache>(() => {
    const blobs = new Map<string, Blob>();
    let bytes = 0;
    return {
      get(id) {
        const value = blobs.get(id);
        if (value) {
          blobs.delete(id);
          blobs.set(id, value);
        }
        return value;
      },
      put(id, blob) {
        const old = blobs.get(id);
        if (old) {
          bytes -= old.size;
          blobs.delete(id);
        }
        if (blob.size > 8 * 1024 * 1024) return;
        blobs.set(id, blob);
        bytes += blob.size;
        while (blobs.size > 32 || bytes > 8 * 1024 * 1024) {
          const key = blobs.keys().next().value;
          if (!key) break;
          bytes -= blobs.get(key)!.size;
          blobs.delete(key);
        }
      },
    };
  }, []);
  return <ThumbnailCache.Provider value={cache}>{children}</ThumbnailCache.Provider>;
}
