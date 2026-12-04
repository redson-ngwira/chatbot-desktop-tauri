import { useEffect, useState } from 'react';
import HighlightedCode from '../chat/HighlightedCode';
import './website-preview.css';

export type WebsiteData = {
  html: string;
  files: { name: string; text: string }[];
};

export default function WebsitePreview({ website }: { website: WebsiteData }) {
  const [url, setURL] = useState('');
  const [showSource, setShowSource] = useState(false);
  const [active, setActive] = useState(0);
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
      </div>
      {showSource && selected ? (
        <HighlightedCode
          key={selected.name}
          text={selected.text}
          language={selected.name.split('.').at(-1) ?? 'html'}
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
              Static preview. Download the site to use scripts or live forms.
            </small>
          </>
        )
      )}
    </div>
  );
}
