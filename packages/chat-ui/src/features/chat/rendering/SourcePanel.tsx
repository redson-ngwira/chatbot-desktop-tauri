import { BookOpen, ChevronRight, PanelRightOpen } from 'lucide-react';
import type { Source } from '../../../shared/types';
import { validSources } from './citations';
import { openDetail } from '../details/store';
export default function SourcePanel({
  sources,
  summary = false,
}: {
  sources?: Source[];
  summary?: boolean;
}) {
  const safe = validSources(sources);
  if (!safe.length) return null;
  const publishers = new Set<string>();
  const preview = safe
    .filter((source) => {
      const host = new URL(source.url).hostname.replace(/^www\./, '');
      if (publishers.has(host)) return false;
      publishers.add(host);
      return true;
    })
    .slice(0, 3);
  const count = `${safe.length} ${safe.length === 1 ? 'source' : 'sources'}`;
  const openSources = () => openDetail({ kind: 'sources', sources: safe });
  if (summary) {
    return (
      <button type="button" className="response-source-summary" onClick={openSources}>
        <BookOpen size={16} aria-hidden="true" />
        <span>
          <strong>{count}</strong>
          <span>
            {preview.map(({ url }) => new URL(url).hostname.replace(/^www\./, '')).join(' · ')}
          </span>
        </span>
        <ChevronRight size={15} aria-hidden="true" />
      </button>
    );
  }
  return (
    <div className="source-peek" aria-label="Response sources">
      {preview.map((source) => {
        const host = new URL(source.url).hostname.replace(/^www\./, '');
        return (
          <button
            type="button"
            key={source.url}
            title={source.title}
            onClick={() => openDetail({ kind: 'source', source, related: safe })}
          >
            <span className="source-initial" aria-hidden="true">
              {host[0].toUpperCase()}
            </span>
            <span>{host}</span>
          </button>
        );
      })}
      <button type="button" onClick={openSources}>
        {count}
        <PanelRightOpen size={13} />
      </button>
    </div>
  );
}
