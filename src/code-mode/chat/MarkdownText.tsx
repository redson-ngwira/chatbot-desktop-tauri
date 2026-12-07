import { parseInline, parseMarkdown, type MdInline } from './markdown.ts';
import './markdown.css';

function Inline({ text, onOpenCanvas }: { text: string; onOpenCanvas?: () => void }) {
  return (
    <>
      {parseInline(text).map((part, i) => renderPart(part, i, onOpenCanvas))}
    </>
  );
}

function renderPart(part: MdInline, key: number, onOpenCanvas?: () => void) {
  if (part.code) {
    return (
      <code key={key} className="cm-md-code-inline">
        {part.text}
      </code>
    );
  }
  if (part.link) {
    if (part.link.startsWith('canvas:')) {
      return (
        <button
          key={key}
          type="button"
          className="cm-md-link"
          onClick={onOpenCanvas}
          title={onOpenCanvas ? undefined : 'Canvas pane is not wired yet'}
        >
          {part.text}
        </button>
      );
    }
    const isHttp = /^https?:\/\//i.test(part.link);
    return (
      <a
        key={key}
        className="cm-md-link"
        href={part.link}
        {...(isHttp ? { target: '_blank', rel: 'noreferrer' } : {})}
        onClick={isHttp ? undefined : (e) => e.preventDefault()}
      >
        {part.text}
      </a>
    );
  }
  if (part.bold) return <strong key={key}>{part.text}</strong>;
  return <span key={key}>{part.text}</span>;
}

/**
 * Assistant prose rendering (screenshot 00_44_52): bold lead-ins,
 * bullet lists, and inline-code chips. Paragraph text keeps the
 * 14.5px assistant measure from chat.css. `canvas:` links render as
 * buttons that open the Canvas pane (01_17_21 Storefront overview).
 */
export default function MarkdownText({
  text,
  onOpenCanvas,
}: {
  text: string;
  onOpenCanvas?: () => void;
}) {
  return (
    <div className="cm-assistant-text">
      {parseMarkdown(text).map((block, i) => {
        switch (block.type) {
          case 'h':
            return (
              <p key={i} className="cm-md-h">
                <Inline text={block.text} onOpenCanvas={onOpenCanvas} />
              </p>
            );
          case 'ul':
            return (
              <ul key={i} className="cm-md-list">
                {block.items.map((item, j) => (
                  <li key={j}>
                    <Inline text={item} onOpenCanvas={onOpenCanvas} />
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
          case 'code':
            return (
              <pre key={i} className="cm-md-codeblock">
                {block.text}
              </pre>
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
