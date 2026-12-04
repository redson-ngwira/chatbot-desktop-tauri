import { useId, useState } from 'react';
import { Check, Copy, CornerDownLeft } from 'lucide-react';
import './source-document.css';

export type SourceSuggestion = { file: string; line: number; text: string; request: string };

export default function SourceDocument({
  text,
  highlighted,
  filename,
  language,
  onSuggest,
}: {
  text: string;
  highlighted: string | null;
  filename?: string;
  language: string;
  onSuggest?: (suggestion: SourceSuggestion) => void;
}) {
  const [line, setLine] = useState<number>();
  const [request, setRequest] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const suggestionId = useId();
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const canSuggest = !!onSuggest && !!filename && lines.length <= 1500;
  return (
    <section className="source-document" aria-label={filename || `${language} source`}>
      <header className="source-document-toolbar">
        <span>{language || 'Plain text'}</span>
        <button type="button" onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopyStatus('Copied');
          } catch {
            setCopyStatus('Couldn’t copy. Select the text to copy it.');
          }
        }}>
          {copyStatus === 'Copied' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          {copyStatus === 'Copied' ? 'Copied' : 'Copy source'}
        </button>
      </header>
      {copyStatus && <span className="sr-only" role="status">{copyStatus}</span>}
      {line && onSuggest && filename && (
        <form className="source-document-suggestion" onSubmit={(event) => {
          event.preventDefault();
          if (!request.trim()) return;
          onSuggest({ file: filename, line, text: lines[line - 1].slice(0, 1000), request: request.trim() });
          setRequest('');
          setLine(undefined);
        }}>
          <label htmlFor={suggestionId}>Suggest a change at line {line}</label>
          <input id={suggestionId} value={request} onChange={(event) => setRequest(event.target.value)} maxLength={2000} required autoFocus />
          <button type="submit" disabled={!request.trim()}><CornerDownLeft size={14} aria-hidden /> Add to draft</button>
          <button type="button" onClick={() => { setLine(undefined); setRequest(''); }}>Cancel</button>
        </form>
      )}
      <div className="source-document-content" tabIndex={0} aria-label="Source lines">
        <div className="source-document-lines" aria-hidden={!canSuggest}>
          {canSuggest ? lines.map((_, index) => (
            <button
              type="button"
              key={index}
              tabIndex={index === (line ?? 1) - 1 ? 0 : -1}
              aria-label={`Suggest a change at line ${index + 1}`}
              aria-pressed={line === index + 1}
              onClick={() => setLine(index + 1)}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                const sibling = event.key === 'ArrowDown'
                  ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling;
                if (sibling instanceof HTMLButtonElement) {
                  event.preventDefault();
                  sibling.focus();
                }
              }}
            >{index + 1}</button>
          )) : <pre>{lines.map((_, index) => index + 1).join('\n')}</pre>}
        </div>
        <pre>{highlighted === null ? <code>{text}</code> : (
          <code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted }} />
        )}</pre>
      </div>
    </section>
  );
}
