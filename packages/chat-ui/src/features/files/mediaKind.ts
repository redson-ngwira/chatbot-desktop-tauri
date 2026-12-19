/** Prefer the stored type. Browser pickers sometimes leave File.type empty. */
export function mediaKind({
  mime,
  name,
}: {
  mime?: string;
  name: string;
}): 'audio' | 'video' | undefined {
  const type = mime?.split(';')[0].trim().toLowerCase();
  if (type?.startsWith('audio/') || type === 'application/ogg') return 'audio';
  if (type?.startsWith('video/')) return 'video';
  if (type && type !== 'application/octet-stream') return undefined;
  if (/\.mp4$/i.test(name)) return 'video';
  if (/\.(?:wav|mp3|m4a|ogg|opus|webm|flac|aac)$/i.test(name)) return 'audio';
  return undefined;
}
