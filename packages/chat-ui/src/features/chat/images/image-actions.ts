import { clientFetch } from '../../../shared/lib/client';

export async function copyPrivateImage(path: string) {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('Image copying is unavailable in this browser. Download the image instead.');
  }
  // Supply a promise immediately to preserve the user's clipboard gesture in Safari.
  const png = (async () => {
    const response = await clientFetch(path);
    if (!response.ok) throw new Error('The image could not be loaded. Sign in again or retry.');
    const blob = await response.blob();
    if (blob.type === 'image/png') return blob;
    const bitmap = await createImageBitmap(blob);
    try {
      if (bitmap.width * bitmap.height > 32_000_000)
        throw new Error('This image is too large to copy. Download it instead.');
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Image copying is unavailable. Download the image instead.');
      context.drawImage(bitmap, 0, 0);
      return await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (value) => (value ? resolve(value) : reject(new Error('The image could not be copied.'))),
          'image/png',
        ),
      );
    } finally {
      bitmap.close();
    }
  })();
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}
