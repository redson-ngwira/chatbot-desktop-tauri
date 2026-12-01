import ExistingFileMenu from './LibraryFileMenu';
import type { LibraryFile } from './types';

export default function FileMenu({
  file,
  userId,
  busy = false,
  onError = () => undefined,
}: {
  file: LibraryFile;
  userId: string;
  busy?: boolean;
  onError?: (error: string) => void;
}) {
  return <ExistingFileMenu file={file} userId={userId} busy={busy} onError={onError} />;
}
