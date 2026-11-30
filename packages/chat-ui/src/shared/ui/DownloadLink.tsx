import type { ComponentProps } from 'react';
import { clientFetch, clientError, isNativeClient, saveClientFile } from '../lib/client';
export default function DownloadLink(
  props: ComponentProps<'a'> & { href: string; download: string },
) {
  return (
    <a
      {...props}
      onClick={(event) => {
        props.onClick?.(event);
        if (!isNativeClient() || event.defaultPrevented) return;
        event.preventDefault();
        void (async () => {
          const response = await (props.href.startsWith('blob:')
            ? globalThis.fetch(props.href)
            : clientFetch(props.href));
          if (!response.ok)
            throw new Error('Your file could not be downloaded. Try signing in again.');
          await saveClientFile(props.download, await response.blob());
        })().catch(clientError);
      }}
    />
  );
}
