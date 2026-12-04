import { useState } from 'react';
import type { CreationMode } from '../../shared/types';
import LibraryPanel from './LibraryPanel';
import { ThumbnailCacheProvider } from './ThumbnailCache';
import { useLibrary } from './useLibrary';
import type { LibraryLocation } from './location';
import type { Filters } from './types';
import './library.css';
import './library-page.css';

export default function LibraryHome({
  userId,
  location,
  onFilters,
  onBrowse,
  onLayout,
  onOpen,
  onCreate,
  busy,
  canImage,
}: {
  userId: string;
  location: LibraryLocation;
  onFilters: (filters: Filters) => void;
  onBrowse: (section: 'files' | 'folders', filters: Filters) => void;
  onLayout: (value: 'grid' | 'list') => void;
  onOpen: (id: string) => void;
  onCreate: (mode: CreationMode) => void;
  busy: boolean;
  canImage: boolean;
}) {
  const state = useLibrary(userId, 'all', { filters: location.filters, onFilters });
  const [working, setWorking] = useState(false);
  return (
    <ThumbnailCacheProvider>
      <LibraryPanel
        page
        state={state}
        userId={userId}
        busy={busy}
        onOpen={(id) => {
          if (!working) onOpen(id);
        }}
        onCreate={onCreate}
        canImage={canImage}
        onWorking={setWorking}
        section={location.section}
        onSection={onBrowse}
        layout={location.view}
        onLayout={onLayout}
      />
    </ThumbnailCacheProvider>
  );
}
