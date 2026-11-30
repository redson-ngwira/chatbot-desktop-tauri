import { ArrowLeft, ExternalLink, Globe } from 'lucide-react';
import type { Source } from '../../../shared/types';
import { openDetail } from './store';
export function SourceDetails({ source, related }: { source: Source; related?: Source[] }) {
  const host = new URL(source.url).hostname.replace(/^www\./, '');
  return (
    <>
      {related && (
        <button
          type="button"
          className="detail-back"
          onClick={() => openDetail({ kind: 'sources', sources: related })}
        >
          <ArrowLeft size={15} />
          All sources
        </button>
      )}
      <div className="detail-publisher">
        <Globe size={14} />
        {source.publisher || host}
      </div>
      <h3>{source.title}</h3>
      {source.date && <p className="detail-meta">{source.date}</p>}
      {source.snippet ? (
        <>
          <h4>Search excerpt</h4>
          <p className="detail-excerpt">{source.snippet}</p>
        </>
      ) : (
        <p className="detail-meta">An excerpt was not supplied with this source.</p>
      )}
      <a className="detail-outbound" href={source.url} target="_blank" rel="noopener noreferrer">
        Read on {host}
        <ExternalLink size={14} />
      </a>
    </>
  );
}
export function SourceList({ sources }: { sources: Source[] }) {
  return (
    <ol className="detail-source-list">
      {sources.map((source, i) => (
        <li key={source.url}>
          <div className="detail-publisher">
            <Globe size={13} />
            {source.publisher || new URL(source.url).hostname.replace(/^www\./, '')}
          </div>
          <button
            type="button"
            className="detail-source-title"
            onClick={() => openDetail({ kind: 'source', source, related: sources })}
          >
            {source.title}
          </button>
          {source.date && <span className="detail-meta">{source.date}</span>}
          {source.snippet && <p>{source.snippet}</p>}
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open source ${i + 1}: ${source.title}`}
          >
            Open source
            <ExternalLink size={13} />
          </a>
        </li>
      ))}
    </ol>
  );
}
