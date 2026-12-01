import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ArrowRight, Download, FolderInput, MoreHorizontal, Pencil, Share2, Star, Trash2 } from 'lucide-react';
import DownloadLink from '../../shared/ui/DownloadLink';
import type { LibraryFile } from '../library/types';

export default function FileMenu({ file }: { file: LibraryFile }) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger className="libnew-menu-trigger" aria-label={`Options for ${file.name}`}>
        <MoreHorizontal size={16} />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="libnew-popover" align="end" sideOffset={6} collisionPadding={12}>
          <Dropdown.Item disabled>
            <Share2 size={15} /> Share
          </Dropdown.Item>
          <Dropdown.Item disabled>
            <Pencil size={15} /> Rename
          </Dropdown.Item>
          <Dropdown.Item asChild>
            <DownloadLink href={`/api/uploads/${file.id}`} download={file.name}>
              <Download size={15} /> Download
            </DownloadLink>
          </Dropdown.Item>
          <Dropdown.Separator />
          <Dropdown.Item disabled>
            <Star size={15} /> Add to Favorites
          </Dropdown.Item>
          <Dropdown.Item disabled>
            <FolderInput size={15} /> Move to folder
          </Dropdown.Item>
          <Dropdown.Separator />
          <Dropdown.Item disabled className="danger">
            <Trash2 size={15} /> Delete
          </Dropdown.Item>
          <Dropdown.Item disabled>
            <ArrowRight size={15} /> Open in chat
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
