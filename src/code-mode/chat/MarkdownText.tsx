import { createElement } from 'react';
import { Check, Circle, LoaderCircle } from 'lucide-react';
import { canvasLinkTarget } from './artifactTarget.ts';
import { parseInline, parseMarkdown, safeImageSrc, safeLinkHref, type MdInline } from './markdown.ts';
import { highlightSource } from '../panes/codeHighlight.ts';
import MermaidDiagram from '../panes/MermaidDiagram.tsx';
import './markdown.css';

function Inline({ text, onOpenCanvas }: { text: string; onOpenCanvas?: (file?: string) => void }) {
  return (
    <>
      {parseInline(text).map((part, i) => renderPart(part, i, onOpenCanvas))}
    </>
  );
}

function renderPart(part: MdInline, key: number, onOpenCanvas?: (file?: string) => void) {
  if (part.code) {
    return (
      <code key={key} className="cm-md-code-inline">
        {part.text}
      </code>
    );
  }
  if (part.image !== undefined) {
    const src = safeImageSrc(part.image);
    if (src === null) return <span key={key}>{part.text}</span>;
    return <img key={key} className="cm-md-img" src={src} alt={part.text} loading="lazy" />;
  }
  if (part.link) {
    if (part.link.startsWith('canvas:')) {
      const target = canvasLinkTarget(part.link);
      return (
        <button
          key={key}
          type="button"
          className="cm-md-link"
          onClick={() => onOpenCanvas?.(target ?? undefined)}
          title={onOpenCanvas ? undefined : 'Canvas pane is not wired yet'}
        >
          {part.text}
        </button>
      );
    }
    const href = safeLinkHref(part.link);
    if (href === null) {
      // Unsafe scheme (javascript:, data:, …): no href emitted at all.
      return (
        <span key={key} className="cm-md-link" title="Blocked unsafe link">
          {part.text}
        </span>
      );
    }
    return (
      <a key={key} className="cm-md-link" href={href} target="_blank" rel="noreferrer">
        {part.text}
      </a>
    );
  }
  if (part.bold) return <strong key={key}>{part.text}</strong>;
  if (part.italic) return <em key={key}>{part.text}</em>;
  if (part.strike) return <del key={key}>{part.text}</del>;
  return <span key={key}>{part.text}</span>;
}

/**
 * Assistant prose rendering: headings, bold/italic/strike, lists,
 * fenced code, blockquotes, tables, images, links. All model text
 * reaches the DOM as React text nodes (never innerHTML), and link/
 * image URLs are scheme-sanitised in markdown.ts helpers. `canvas:`
 * links render as buttons that open the named canvas/file target in the
 * Canvas/Editor pane.
 */
export default function MarkdownText({
  text,
  onOpenCanvas,
}: {
  text: string;
  onOpenCanvas?: (file?: string) => void;
}) {
  return (
    <div className="cm-assistant-text">
      {parseMarkdown(text).map((block, i) => {
        switch (block.type) {
          case 'h':
            return createElement(
              `h${Math.min(6, Math.max(1, block.level))}`,
              { key: i, className: 'cm-md-h' },
              <Inline text={block.text} onOpenCanvas={onOpenCanvas} />,
            );
          case 'ul':
            return (
              <ul key={i} className="cm-md-list">
                {block.items.map((item, j) => (
                  <li key={j} className={item.task ? 'cm-md-task' : undefined} data-task={item.task}>
                    {item.task === 'pending' ? <Circle size={13} aria-hidden className="cm-md-task-icon" />
                      : item.task === 'in-progress' ? <LoaderCircle size={13} aria-hidden className="cm-md-task-icon cm-md-task-spin" />
                      : item.task === 'done' ? <Check size={13} aria-hidden className="cm-md-task-icon cm-md-task-done" />
                      : null}
                    <Inline text={item.text} onOpenCanvas={onOpenCanvas} />
                  </li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={i} className="cm-md-list">
                {block.items.map((item, j) => (
                  <li key={j}>
                    <Inline text={item} onOpenCanvas={onOpenCanvas} />
                  </li>
                ))}
              </ol>
            );
          case 'code': {
            if ((block.lang ?? '').toLowerCase() === 'mermaid') {
              return <MermaidDiagram key={i} source={block.text} />;
            }
            // Syntax tokens from panes/codeHighlight (rp-tok-* classes,
            // palette in markdown.css); unknown language renders plain.
            const tokens = highlightSource(block.text, block.lang ?? '');
            return (
              <pre key={i} className="cm-md-codeblock" data-lang={block.lang}>
                {tokens.map((tok, j) => (
                  <span key={j} className={tok.c ? `rp-tok-${tok.c}` : undefined}>{tok.text}</span>
                ))}
              </pre>
            );
          }
          case 'quote':
            return (
              <blockquote key={i} className="cm-md-quote">
                <Inline text={block.text} onOpenCanvas={onOpenCanvas} />
              </blockquote>
            );
          case 'hr':
            return <hr key={i} className="cm-md-hr" />;
          case 'table':
            return (
              <table key={i} className="cm-md-table">
                <thead>
                  <tr>
                    {block.head.map((cell, j) => (
                      <th key={j}>
                        <Inline text={cell} onOpenCanvas={onOpenCanvas} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, j) => (
                        <td key={j}>
                          <Inline text={cell} onOpenCanvas={onOpenCanvas} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          default:
            return (
              <p key={i} className="cm-md-p">
                <Inline text={block.text} onOpenCanvas={onOpenCanvas} />
              </p>
            );
        }
      })}
    </div>
  );
}
