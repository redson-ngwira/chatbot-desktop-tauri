export default function Editor({ file, content }: { file: string; content: string }) {
  return (
    <div className="code-editor">
      <div className="code-panel-title">{file || 'Select a source file'}</div>
      <pre>{content}</pre>
    </div>
  );
}
