import { useEffect, useState } from 'react';
import MarkdownContent from '../chat/rendering/MarkdownContent';
import HighlightedCode from '../chat/HighlightedCode';
import { sourceFileType } from '../files/sourceFile';
import { api } from '../../shared/lib/api';
import PresentationPreview, { type Slide } from './PresentationPreview';
import WordPreview, { type WordBlock } from './WordPreview';
import WorkbookPreview, { type WorkbookSheet } from './WorkbookPreview';
import WebsitePreview, { type WebsiteData } from './WebsitePreview';
import type { SourceSuggestion } from '../files/SourceDocument';
import './document-preview.css';
type Preview = {
  kind: string;
  text?: string;
  truncated: boolean;
  sheets?: WorkbookSheet[];
  slides?: Slide[];
  pages?: WordBlock[][];
  website?: WebsiteData;
};
export default function DocumentPreview({ id, name, onSuggest }: {
  id: string;
  name?: string;
  onSuggest?: (suggestion: SourceSuggestion) => void;
}) {
  const [data, setData] = useState<Preview>();
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setData(undefined);
    setError('');
    void api<Preview>(`/uploads/${id}/preview`, { signal: abort.signal })
      .then((value) => {
        if (!abort.signal.aborted) setData(value);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, [id, version]);
  if (error)
    return (
      <p className="form-error" role="alert">
        {error} <button onClick={() => setVersion((v) => v + 1)}>Retry preview</button>
      </p>
    );
  if (!data) return <p role="status">Preparing preview…</p>;
  const hasWordPages = data.pages?.some((p) => p.length);
  const language = name ? sourceFileType(name)?.syntax : undefined;
  return (
    <section className="library-document-preview" aria-label="File content preview">
      {hasWordPages && data.pages && <WordPreview key={id} pages={data.pages} />}
      {!hasWordPages &&
        data.text !== undefined &&
        (data.kind === 'markdown' ? (
          <MarkdownContent content={data.text} />
        ) : data.kind === 'text' && name && sourceFileType(name) ? (
          <HighlightedCode text={data.text} language={language ?? ''} filename={name} onSuggest={onSuggest} filePreview />
        ) : (
          <pre className={data.kind === 'document' ? 'library-word-text' : undefined} tabIndex={0}>
            {data.text}
          </pre>
        ))}
      {data.slides && <PresentationPreview slides={data.slides} />}
      {data.website && <WebsitePreview key={id} website={data.website} name={name} onSuggest={onSuggest} />}
      {data.sheets && (
        <WorkbookPreview key={id} sheets={data.sheets} csv={/\.csv$/i.test(name ?? '')} />
      )}
      {!data.sheets && data.truncated && (
        <p className="field-help">
          This is a limited preview. Download the file for its full contents. Formulas, scripts and
          external links are not evaluated.
        </p>
      )}
    </section>
  );
}
