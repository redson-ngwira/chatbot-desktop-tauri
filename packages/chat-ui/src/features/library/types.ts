import type { libraryAPI } from '../../shared/graphql/library';
export type LibraryFile = Awaited<ReturnType<typeof libraryAPI.list>>['items'][number];
export type LibraryDetails = Awaited<ReturnType<typeof libraryAPI.file>>;
export type LibrarySource = LibraryDetails['sources'][number];
export type LibraryStats = Awaited<ReturnType<typeof libraryAPI.stats>>;
export type Kind = 'all' | 'images' | 'documents' | 'spreadsheets' | 'pdfs' | 'audio' | 'text';
export type Filters = {
  folderId?: string;
  search: string;
  kind: Kind;
  origin: 'all' | 'generated' | 'uploaded';
  sort: 'newest' | 'oldest' | 'name';
  starred: boolean;
};
export const kinds: { id: Kind; label: string }[] = [
  { id: 'all', label: 'All files' },
  { id: 'images', label: 'Images' },
  { id: 'documents', label: 'Documents' },
  { id: 'spreadsheets', label: 'Spreadsheets' },
  { id: 'pdfs', label: 'PDFs' },
  { id: 'audio', label: 'Audio' },
  { id: 'text', label: 'Text & code' },
];
