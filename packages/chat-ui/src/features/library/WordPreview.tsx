import { useState } from 'react';

export type WordBlock = {
  style: string;
  text?: string;
  rows?: string[][];
  image?: string;
  header?: boolean;
};

function ContentBlock({ block }: { block: WordBlock }) {
  switch (block.style) {
    case 'title':
      return <h3 className="word-page-title">{block.text}</h3>;
    case 'heading':
      return <h4>{block.text}</h4>;
    case 'subheading':
      return <h5>{block.text}</h5>;
    case 'quote':
      return <blockquote>{block.text}</blockquote>;
    case 'code':
      return (
        <pre>
          <code>{block.text}</code>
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
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {(header ? rows.slice(1) : rows).map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return <p data-style={block.style}>{block.text}</p>;
  }
}

export default function WordPreview({ pages }: { pages: WordBlock[][] }) {
  const [active, setActive] = useState(0);
  const index = Math.min(active, pages.length - 1);
  if (index < 0) return null;
  return (
    <div className={pages.length > 1 ? 'word-preview word-preview-paged' : 'word-preview'}>
      {pages.length > 1 && (
        <nav className="word-pages" aria-label="Document pages">
          {pages.map((page, i) => (
            <button
              type="button"
              key={i}
              aria-current={index === i ? 'page' : undefined}
              onClick={() => setActive(i)}
            >
              <span className="word-page-miniature" aria-hidden="true">
                {page.slice(0, 7).map((block, j) => (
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
      <article className="word-page" aria-label={'Document page ' + (index + 1)}>
        {pages[index].map((block, i) => (
          <ContentBlock block={block} key={i} />
        ))}
      </article>
    </div>
  );
}
