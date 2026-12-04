import { useState } from 'react';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { helpArticles } from './articles';
import { isNativeClient } from '../../shared/lib/client';
import type { AccountDestination } from '../account/types';
export default function HelpCenter({
  onNavigate,
  onReport,
}: {
  onNavigate: (destination: AccountDestination) => void;
  onReport: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const article = helpArticles.find((item) => item.id === selected);
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const visible = helpArticles.filter((item) =>
    words.every((word) =>
      `${item.title} ${item.summary} ${item.paragraphs.join(' ')}`
        .toLocaleLowerCase()
        .includes(word),
    ),
  );
  if (article)
    return (
      <article className="help-article">
        <button className="help-back" onClick={() => setSelected(null)}>
          <ArrowLeft size={15} />
          All help topics
        </button>
        <h3>{article.title}</h3>
        {article.paragraphs.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        {article.action && (
          <button
            className="secondary-button"
            onClick={() => onNavigate(article.action!.destination)}
          >
            {article.action.label}
          </button>
        )}
        {article.id === 'troubleshooting' && (
          <button className="secondary-button" onClick={onReport}>
            Report a problem
          </button>
        )}
      </article>
    );
  return (
    <div>
      <label className="help-search">
        <Search size={17} />
        <input
          aria-label="Search help"
          type="search"
          placeholder="Search help topics"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="help-topic-list">
        {visible.map((item) => (
          <button key={item.id} onClick={() => setSelected(item.id)}>
            <span>
              <strong>{item.title}</strong>
              <small>{item.summary}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
      {!visible.length && (
        <p className="help-empty" role="status">
          No matching topics. Try another word, or report a problem.
        </p>
      )}
      <div className="help-contact">
        {!isNativeClient() && <p><a href="/docs">Open the documentation website</a></p>}
        <p>Something still isn’t working?</p>
        <button className="secondary-button" onClick={onReport}>
          Report a problem
        </button>
      </div>
    </div>
  );
}
