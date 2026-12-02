import { ClipboardList, X } from 'lucide-react';

interface Props {
  path: string;
  content: string;
  dirty: boolean;
  staging: boolean;
  error: string;
  onChange: (value: string) => void;
  onStage: () => void;
  onClose: () => void;
}

export default function Editor({
  path,
  content,
  dirty,
  staging,
  error,
  onChange,
  onStage,
  onClose,
}: Props) {
  return (
    <form
      className="code-document-editor"
      onSubmit={(event) => {
        event.preventDefault();
        onStage();
      }}
    >
      <textarea
        aria-label={`Edit ${path}`}
        value={content}
        onChange={(event) => onChange(event.target.value)}
        disabled={staging}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            if (!staging && dirty) onStage();
          }
        }}
      />
      {error && <p role="alert">{error}</p>}
      <div className="code-document-actions">
        <button type="submit" disabled={!dirty || staging}>
          <ClipboardList size={15} aria-hidden /> {staging ? 'Staging…' : 'Stage for review'}
        </button>
        <button type="button" onClick={onClose} disabled={staging}>
          <X size={15} aria-hidden /> Close editor
        </button>
      </div>
    </form>
  );
}
