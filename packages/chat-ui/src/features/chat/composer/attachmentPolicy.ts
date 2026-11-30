import { hasServerFeature } from '../../../shared/lib/client';
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export function attachmentPolicy() {
  const batches = hasServerFeature('image-batches');
  return { maxFiles: batches ? 20 : 4, maxBytes: (batches ? 64 : 16) * 1024 * 1024 };
}
export const isImageFile = (file: File) =>
  /^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
