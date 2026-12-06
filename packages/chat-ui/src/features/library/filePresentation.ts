import type { LibraryFile } from './types';
import { sourceFileType } from '../files/sourceFile';

export function isMarkdownFile(file: { mime?: string; name: string }) {
  return (
    file.mime === 'text/markdown' || (!!file.mime?.startsWith('text/') && /\.md$/i.test(file.name))
  );
}
export function isOfficeFile(mime = '') {
  return /\.(wordprocessingml|spreadsheetml|presentationml)\./.test(mime);
}
export function filePresentation(file: Pick<LibraryFile, 'mime' | 'name'>) {
  const mime = file.mime;
  if (mime.startsWith('image/')) return { label: 'Image', tone: 'image' };
  if (mime === 'application/pdf') return { label: 'PDF', tone: 'pdf' };
  if (mime.includes('wordprocessing')) return { label: 'Word document', tone: 'document' };
  if (mime.includes('spreadsheet')) return { label: 'Spreadsheet', tone: 'spreadsheet' };
  if (mime === 'text/csv' || (mime.startsWith('text/') && /\.csv$/i.test(file.name)))
    return { label: 'CSV', tone: 'spreadsheet' };
  if (mime.includes('presentationml'))
    return { label: 'PowerPoint presentation', tone: 'document' };
  if (mime === 'application/zip') return { label: 'Website ZIP', tone: 'file' };
  if (mime.startsWith('audio/')) return { label: 'Audio', tone: 'audio' };
  if (mime.startsWith('video/')) return { label: 'Video', tone: 'file' };
  if (isMarkdownFile(file)) return { label: 'Markdown document', tone: 'text' };
  const code = sourceFileType(file.name);
  if (code) return { label: code.label, tone: 'text' };
  if (mime.startsWith('text/') || /\.(json|csv|md|py|go|js|ts|css|html)$/i.test(file.name))
    return { label: 'Text & code', tone: 'text' };
  return { label: 'File', tone: 'file' };
}
export function dateGroup(timestamp: number) {
  const date = new Date(timestamp),
    today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const week = new Date(today);
  week.setDate(today.getDate() - 7);
  return date >= today
    ? 'Today'
    : date >= yesterday
      ? 'Yesterday'
      : date >= week
        ? 'Last 7 days'
        : 'Earlier';
}
export function shortDate(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    ...(new Date(timestamp).getFullYear() !== new Date().getFullYear()
      ? { year: 'numeric' as const }
      : {}),
  }).format(timestamp);
}

export function canPreviewDocument(file: { name: string; mime?: string }) {
  return (
    isMarkdownFile(file) ||
    isOfficeFile(file.mime) ||
    file.mime === 'application/zip' ||
    file.mime === 'application/pdf' ||
    !!file.mime?.startsWith('text/') ||
    file.mime === 'application/json'
  );
}
