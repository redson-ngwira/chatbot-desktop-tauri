import { ChevronRight, Folder, Paperclip, Pencil, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import CodeTabs from './CodeTabs';
import CodeViewer from './CodeViewer';
import Editor from './Editor';
import FileFinder from './FileFinder';
import FileTree from './FileTree';
import type { useCodeDocuments } from '../hooks/useCodeDocuments';
import type { useCodeFiles } from '../hooks/useCodeFiles';

interface Props {
  files: ReturnType<typeof useCodeFiles>;
  documents: ReturnType<typeof useCodeDocuments>;
  onOpenFolder: () => void;
  canOpenFolder: boolean;
  attached: boolean;
  canAttach: boolean;
  onAttachFile: (path: string) => void;
}

export default function FilesPane({
  files,
  documents,
  onOpenFolder,
  canOpenFolder,
  attached,
  canAttach,
  onAttachFile,
}: Props) {
  const [finding, setFinding] = useState(false);
  const [confirmClose, setConfirmClose] = useState<{ path: string; closeTab: boolean }>();
  const confirmation = useRef<HTMLDivElement>(null);
  const parts = files.activeTab.split('/').filter(Boolean);
  const { document, draft, isDirty, staging } = documents;

  useEffect(() => {
    if (confirmClose) confirmation.current?.focus();
  }, [confirmClose]);

  function closeEditor(path: string, closeTab: boolean) {
    if (staging) return;
    if (isDirty(path)) {
      setConfirmClose({ path, closeTab });
      return;
    }
    documents.discard(path);
    if (closeTab) files.closeTab(path);
  }

  return (
    <div className="code-files-pane">
      <div className="code-files-main">
        <CodeTabs
          tabs={files.tabs}
          active={files.activeTab}
          onSelect={files.openFile}
          onClose={(path) => closeEditor(path, true)}
          isDirty={isDirty}
          onFind={() => setFinding(true)}
          canFind={!!files.root}
          disabled={staging || files.opening}
        />
        <div className="code-file-toolbar">
          <div className="code-breadcrumbs" aria-label="File path">
            {parts.map((part, index) => (
              <span key={`${part}-${index}`}>
                {index > 0 && <ChevronRight size={12} aria-hidden />}
                {index === parts.length - 1 ? (
                  part
                ) : (
                  <button
                    type="button"
                    disabled={staging || files.opening}
                    onClick={() => files.navigate(parts.slice(0, index + 1).join('/'))}
                  >
                    {part}
                  </button>
                )}
              </span>
            ))}
          </div>
          {files.activeTab && (
            <div className="code-file-actions">
              <button
                type="button"
                aria-label={
                  attached ? 'File included in task context' : 'Include file in task context'
                }
                title={attached ? 'Included in task context' : 'Include file in task context'}
                disabled={attached || !canAttach || document?.text === undefined}
                onClick={() => onAttachFile(files.activeTab)}
              >
                <Paperclip size={15} aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Reload file from disk"
                disabled={staging || !!draft}
                onClick={documents.reload}
              >
                <RefreshCw size={15} aria-hidden />
              </button>
              <button
                type="button"
                disabled={document?.text === undefined || !!draft || staging}
                onClick={documents.edit}
              >
                <Pencil size={14} aria-hidden /> Edit file
              </button>
            </div>
          )}
          {!files.root && (
            <button
              type="button"
              disabled={!canOpenFolder}
              onClick={onOpenFolder}
              className="code-open-button"
            >
              <Folder size={14} aria-hidden /> Open folder
            </button>
          )}
        </div>
        {confirmClose && (
          <div className="code-discard-confirm" ref={confirmation} tabIndex={-1}>
            <p>Discard unsaved edits to {confirmClose.path}?</p>
            <button type="button" onClick={() => setConfirmClose(undefined)}>
              Keep editing
            </button>
            <button
              type="button"
              onClick={() => {
                documents.discard(confirmClose.path);
                if (confirmClose.closeTab) files.closeTab(confirmClose.path);
                setConfirmClose(undefined);
              }}
            >
              Discard edits
            </button>
          </div>
        )}
        {draft ? (
          <Editor
            key={files.activeTab}
            path={files.activeTab}
            content={draft.content}
            dirty={isDirty(files.activeTab)}
            staging={staging}
            error={documents.stageError}
            onChange={documents.setContent}
            onStage={() => void documents.stage()}
            onClose={() => closeEditor(files.activeTab, false)}
          />
        ) : !files.activeTab ? (
          <div className="code-viewer-empty">Open a project file to preview it.</div>
        ) : document?.error ? (
          <p className="code-viewer-empty" role="alert">
            {document.error}
          </p>
        ) : document?.excerpt !== undefined ? (
          <div className="code-viewer-shell">
            <p className="code-viewer-empty">Read-only excerpt near line {document.line}</p>
            <pre className="code-source" tabIndex={0}>{document.excerpt}</pre>
          </div>
        ) : document?.text === undefined ? (
          <p className="code-viewer-empty" role="status">
            Loading file…
          </p>
        ) : (
          <CodeViewer key={files.activeTab} path={files.activeTab} content={document.text} initialLine={files.selectedLine} />
        )}
      </div>
      <FileTree
        directory={files.directory}
        entries={files.entries}
        filter={files.filter}
        active={files.activeTab}
        onFilter={files.setFilter}
        onNavigate={files.navigate}
        onOpen={files.openFile}
        disabled={staging || files.opening}
      />
      {finding && files.root && (
        <FileFinder
          close={() => setFinding(false)}
          open={(path) => {
            files.openFile(path);
            setFinding(false);
          }}
        />
      )}
    </div>
  );
}
