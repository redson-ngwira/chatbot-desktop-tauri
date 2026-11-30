import { Folder } from 'lucide-react';
export default function ProjectContextBanner({
  name,
  onOpen,
  onLeave,
  busy,
}: {
  name?: string;
  onOpen: () => void;
  onLeave?: () => void;
  busy: boolean;
}) {
  return (
    <div className="project-context">
      <button onClick={onOpen}>
        <Folder size={15} />
        {name ?? 'Project'}
        <span>Instructions & files</span>
      </button>
      {onLeave && (
        <button disabled={busy} onClick={onLeave}>
          Leave project
        </button>
      )}
    </div>
  );
}
