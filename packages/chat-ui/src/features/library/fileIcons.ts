import { FileArchive, FileText, Image, Music, Presentation, Sheet } from 'lucide-react';
import type { LibraryFile } from '../library/types';

export function iconFor(file: LibraryFile) {
  if (file.mime.startsWith('audio/')) return Music;
  if (file.mime.startsWith('image/')) return Image;
  if (file.mime.includes('spreadsheet')) return Sheet;
  if (file.mime.includes('presentation')) return Presentation;
  if (file.mime === 'application/zip') return FileArchive;
  return FileText;
}

export function toneFor(file: LibraryFile) {
  if (file.mime === 'application/pdf') return 'pdf';
  if (file.mime.includes('presentation')) return 'presentation';
  if (file.mime.includes('spreadsheet')) return 'spreadsheet';
  if (file.mime.startsWith('image/')) return 'image';
  if (file.mime.startsWith('audio/')) return 'audio';
  return 'file';
}
