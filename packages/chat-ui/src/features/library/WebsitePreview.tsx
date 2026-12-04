import { useEffect, useState } from 'react';
import HighlightedCode from '../chat/HighlightedCode';
import type { SourceSuggestion } from '../files/SourceDocument';
import { downloadText } from '../../shared/lib/api';
import { Download } from 'lucide-react';
import './website-preview.css';

export type WebsiteData = {
  html: string;
  files: { name: string; text: string }[];
};

export default function WebsitePreview({ website, name, onSuggest }: {
  website: WebsiteData;
  name?: string;
  onSuggest?: (suggestion: SourceSuggestion) => void;
}) {
  const [url, setURL] = useState('');
  const [showSource, setShowSource] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const preview = URL.createObjectURL(
      new Blob([website.html], { type: 'text/html;charset=utf-8' }),
    );
    setURL(preview);
    return () => URL.revokeObjectURL(preview);
  }, [website.html]);
  const selected = website.files[active];
  return (
    <div className="website-preview">
      <div className="website-preview-toolbar" aria-label="Website view">
        <button type="button" aria-pressed={!showSource} onClick={() => setShowSource(false)}>
          Preview
        </button>
        <button type="button" aria-pressed={showSource} onClick={() => setShowSource(true)}>
          Source
        </button>
        {showSource && website.files.length > 1 && (
          <select
            aria-label="Website source file"
            value={active}
            onChange={(event) => setActive(Number(event.target.value))}
          >
            {website.files.map((file, index) => (
              <option key={file.name} value={index}>
                {file.name}
              </option>
            ))}
          </select>
        )}
        <button type="button" className="website-export" onClick={async () => {
          try {
            if (showSource && selected) await downloadText(selected.name.split('/').at(-1) ?? 'source.txt', selected.text, 'text/plain');
            else await downloadText(`${(name ?? 'website').replace(/\.[^.]+$/, '')}-preview.html`, website.html, 'text/html');
            setError('');
          } catch {
            setError('Couldn’t save the file. Try again.');
          }
        }}>
          <Download size={14} aria-hidden /> {showSource ? 'Save source' : 'Save preview HTML'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {showSource && selected ? (
        <HighlightedCode
          key={selected.name}
          text={selected.text}
          language={selected.name.split('.').at(-1) ?? 'html'}
          filename={selected.name}
          onSuggest={onSuggest}
          filePreview
        />
      ) : (
        url && (
          <>
            <iframe
              title="Website layout preview"
              src={url}
              sandbox=""
              referrerPolicy="no-referrer"
            />
            <small className="field-help">
              Layout preview. Download the original site to run scripts and forms.
            </small>
          </>
        )
      )}
    </div>
  );
}
