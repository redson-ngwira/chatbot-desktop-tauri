import { useEffect, useState, type ComponentProps } from 'react';
import { clientFetch, isNativeClient } from '../lib/client';
export function useFileURL(path: string) {
  const native = isNativeClient();
  const [value, setValue] = useState<{ path: string; url?: string; error?: string }>({ path });
  useEffect(() => {
    if (!native || !path) return;
    const controller = new AbortController();
    let objectURL: string | undefined;
    void clientFetch(path, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('File preview unavailable.');
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectURL = URL.createObjectURL(blob);
        setValue({ path, url: objectURL });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setValue({ path, error: error.message });
      });
    return () => {
      controller.abort();
      if (objectURL) URL.revokeObjectURL(objectURL);
    };
  }, [native, path]);
  return native ? (value.path === path ? value : { path }) : { path, url: path };
}
export function PrivateImage({ src, ...props }: ComponentProps<'img'> & { src: string }) {
  const file = useFileURL(src);
  return file.error ? <span role="status">{file.error}</span> : <img {...props} src={file.url} />;
}
