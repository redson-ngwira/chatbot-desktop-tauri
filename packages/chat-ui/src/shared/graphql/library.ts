import { execute } from './client';
import {
  LibraryFoldersDocument,
  SaveLibraryFolderDocument,
  DeleteLibraryFolderDocument,
  MoveLibraryFileDocument,
  LibraryDocument,
  LibraryFileDocument,
  LibraryStatsDocument,
  UpdateLibraryFileDocument,
} from './generated';
import type { LibraryFilter, LibraryPatch } from './generated';
export const libraryAPI = {
  async folders(signal?: AbortSignal) {
    return (await execute({ document: LibraryFoldersDocument, signal })).libraryFolders;
  },
  async saveFolder(id: string, name: string, revision = 0) {
    return (
      await execute({ document: SaveLibraryFolderDocument, variables: { id, name, revision } })
    ).saveLibraryFolder;
  },
  async deleteFolder(id: string, revision: number) {
    return (await execute({ document: DeleteLibraryFolderDocument, variables: { id, revision } }))
      .deleteLibraryFolder;
  },
  async moveFile(id: string, folderId: string, revision: number) {
    return (
      await execute({ document: MoveLibraryFileDocument, variables: { id, folderId, revision } })
    ).moveLibraryFile;
  },
  async list(input: LibraryFilter, signal?: AbortSignal) {
    // Send defaults explicitly: older servers validate omitted non-null input
    // fields before applying their schema defaults. No folder means all files.
    const filters: LibraryFilter = {
      folderId: input.folderId ?? '',
      search: input.search ?? '',
      kind: input.kind ?? 'all',
      origin: input.origin ?? 'all',
      sort: input.sort ?? 'newest',
      starred: input.starred ?? false,
      after: input.after ?? '',
      limit: input.limit ?? 24,
    };
    return (await execute({ document: LibraryDocument, variables: { input: filters }, signal }))
      .library;
  },
  async file(id: string, sourceOffset = 0, signal?: AbortSignal) {
    return (
      await execute({ document: LibraryFileDocument, variables: { id, sourceOffset }, signal })
    ).libraryFile;
  },
  async stats(signal?: AbortSignal) {
    return (await execute({ document: LibraryStatsDocument, signal })).libraryStats;
  },
  async update(input: LibraryPatch) {
    return (await execute({ document: UpdateLibraryFileDocument, variables: { input } }))
      .updateLibraryFile;
  },
};
