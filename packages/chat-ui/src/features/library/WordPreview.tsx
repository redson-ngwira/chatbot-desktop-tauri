import { useEffect, useMemo, useRef, useState } from 'react';

export type WordBlock = {
  style: string;
  text?: string;
  rows?: string[][];
  image?: string;
  header?: boolean;
};

function ContentBlock({ block, query }: { block: WordBlock; query: string }) {
  function highlight(value = '') {
    if (!query) return value;
    const pattern = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return value.split(new RegExp('(' + pattern + ')', 'gi')).map((part, i) =>
      i % 2 ? <mark key={i}>{part}</mark> : part,
    );
  }
  switch (block.style) {
    case 'title':
      return <h3 className="word-page-title">{highlight(block.text)}</h3>;
    case 'heading':
      return <h4>{highlight(block.text)}</h4>;
    case 'subheading':
      return <h5>{highlight(block.text)}</h5>;
    case 'quote':
      return <blockquote>{highlight(block.text)}</blockquote>;
    case 'code':
      return (
        <pre>
          <code>{highlight(block.text)}</code>
        </pre>
      );
    case 'image':
      return block.image ? <img src={block.image} alt="Embedded document image" /> : null;
    case 'table':
      const rows = block.rows ?? [];
      const header = block.header ? rows[0] : undefined;
      return (
        <div className="word-table-scroll" role="region" aria-label="Document table" tabIndex={0}>
          <table>
            {header && (
              <thead>
                <tr>
                  {header.map((cell, index) => (
                    <th key={index} scope="col">
                      {highlight(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {(header ? rows.slice(1) : rows).map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j}>{highlight(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return <p data-style={block.style}>{highlight(block.text)}</p>;
  }
}

export default function WordPreview({ pages }: { pages: WordBlock[][] }) {
  const [active, setActive] = useState(0);
  const [search, setSearch] = useState('');
  const [size, setSize] = useState(100);
  const reader = useRef<HTMLDivElement>(null);
  const query = search.trim();
  const matches = useMemo(() => {
    const needle = query.toLowerCase();
    return pages.map((_, i) => i).filter(i => !needle || pages[i].some(block =>
      block.text?.toLowerCase().includes(needle) ||
      block.rows?.some(row => row.some(cell => cell.toLowerCase().includes(needle))),
    ));
  }, [pages, query]);
  const index = matches.includes(active) ? active : matches[0] ?? 0;
  const position = matches.indexOf(index);
  useEffect(() => {
    const target = reader.current?.querySelector('article mark') ?? reader.current?.querySelector('article');
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    reader.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [index, query]);
  if (!pages.length) return <p>No readable pages.</p>;
  return (
    <div className="word-reader" ref={reader}>
      <div className="word-tools" role="group" aria-label="Reading controls">
        <input type="search" placeholder="Find in document" aria-label="Find in document"
          value={search} onChange={e => setSearch(e.target.value)} />
        <button type="button" disabled={position <= 0} aria-label="Previous page"
          onClick={() => setActive(matches[position - 1])}>‹</button>
        {matches.length ? (
          <select aria-label="Go to page" value={index} onChange={e => setActive(Number(e.target.value))}>
            {matches.map(i => <option key={i} value={i}>Page {i + 1} of {pages.length}</option>)}
          </select>
        ) : <span role="status">No matches</span>}
        <button type="button" disabled={position + 1 >= matches.length} aria-label="Next page"
          onClick={() => setActive(matches[position + 1])}>›</button>
        <button type="button" disabled={size <= 80} aria-label="Decrease text size" onClick={() => setSize(size - 10)}>A−</button>
        <button type="button" disabled={size >= 160} aria-label="Increase text size" onClick={() => setSize(size + 10)}>A+</button>
      </div>
      {!!matches.length && <div className={pages.length > 1 ? 'word-preview word-preview-paged' : 'word-preview'}>
      {pages.length > 1 && (
        <nav className="word-pages" aria-label="Document pages">
          {matches.map(i => (
            <button
              type="button"
              key={i}
              aria-current={index === i ? 'page' : undefined}
              onClick={() => setActive(i)}
            >
              <span className="word-page-miniature" aria-hidden="true">
                {pages[i].slice(0, 7).map((block, j) => (
                  <span key={j} className="word-page-miniature-block" data-style={block.style}>
                    {block.image ? (
                      <img src={block.image} alt="" loading="lazy" />
                    ) : block.rows ? (
                      block.rows
                        .slice(0, 4)
                        .map((row, i) => <small key={i}>{row.join('  |  ')}</small>)
                    ) : (
                      block.text
                    )}
                  </span>
                ))}
              </span>
              <span>Page {i + 1}</span>
            </button>
          ))}
        </nav>
      )}
      <article style={{ fontSize: size / 100 + "rem" }} className="word-page" aria-label={'Document page ' + (index + 1)}>
        {pages[index].map((block, i) => (
          <ContentBlock query={query} block={block} key={i} />
        ))}
      </article>
      </div>}
    </div>
  );
}
