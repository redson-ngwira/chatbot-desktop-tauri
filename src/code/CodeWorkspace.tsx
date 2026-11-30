import Changes from './components/Changes';
import Editor from './components/Editor';
import FileTree from './components/FileTree';
import TaskPanel from './components/TaskPanel';
import { useCodeWorkspace } from './hooks/useCodeWorkspace';
import './styles/index.css';

export default function CodeWorkspace({ onBack }: { onBack: () => void }) {
  const code = useCodeWorkspace();
  return (
    <div className="code-host">
      <header className="code-header">
        <button className="code-back" onClick={onBack}>
          ← Chat
        </button>
        <strong>Code</strong>
        <span className="code-root">{code.root || 'No project folder open'}</span>
        <button className="code-primary" onClick={() => void code.openFolder()}>
          Open folder
        </button>
      </header>
      {code.error && (
        <p className="code-error" role="alert">
          {code.error}
        </p>
      )}
      <div className="code-body">
        <FileTree
          directory={code.directory}
          entries={code.entries}
          query={code.query}
          searchResult={code.searchResult}
          onQuery={code.setQuery}
          onDirectory={(path) => {
            code.setDirectory(path);
            code.refreshEntries(path);
          }}
          onFile={(path) => void code.openFile(path)}
          onSearch={() => void code.search()}
        />
        <section className="code-main">
          <Editor file={code.file} content={code.content} />
          <Changes
            changes={code.changes}
            onReview={(id, approve) => void code.review(id, approve)}
            onUndo={(id) => void code.undo(id)}
          />
        </section>
        <TaskPanel
          messages={code.messages}
          models={code.models}
          model={code.model}
          draft={code.draft}
          busy={code.busy}
          onModel={code.setModel}
          onDraft={code.setDraft}
          onSend={() => void code.sendTask()}
        />
      </div>
    </div>
  );
}
