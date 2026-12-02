import { ChevronRight, Folder } from 'lucide-react';
import CodeTabs from './CodeTabs';
import CodeViewer from './CodeViewer';
import FileTree from './FileTree';
import type { useCodeFiles } from '../hooks/useCodeFiles';

type Files = ReturnType<typeof useCodeFiles>;

interface Props {
  files: Files;
  onOpenFolder: () => void;
  canOpenFolder: boolean;
}

export default function FilesPane({ files, onOpenFolder, canOpenFolder }: Props) {
  const parts = files.activeTab.split('/').filter(Boolean);
  return (
    <div className="code-files-pane">
      <div className="code-files-main">
        <CodeTabs
          tabs={files.tabs}
          active={files.activeTab}
          onSelect={(path) => void files.openFile(path)}
          onClose={files.closeTab}
          onFilter={() => document.querySelector<HTMLInputElement>('.code-filter input')?.focus()}
        />
        <div className="code-file-toolbar">
          <div className="code-breadcrumbs">
            {parts.map((part, index) => (
              <span key={`${part}-${index}`}>
                {index > 0 && <ChevronRight size={12} />}
                {part}
              </span>
            ))}
          </div>
          <button
            type="button"
            disabled={!canOpenFolder}
            onClick={onOpenFolder}
            className="code-open-button"
          >
            <Folder size={14} /> Open
          </button>
        </div>
        {files.activeTab ? (
          <CodeViewer path={files.activeTab} content={files.content} />
        ) : (
          <div className="code-viewer-empty">Select a file from the tree to preview it.</div>
        )}
      </div>
      <FileTree
        directory={files.directory}
        entries={files.entries}
        filter={files.filter}
        active={files.activeTab}
        onFilter={files.setFilter}
        onNavigate={files.navigate}
        onOpen={(path) => void files.openFile(path)}
      />
    </div>
  );
}
