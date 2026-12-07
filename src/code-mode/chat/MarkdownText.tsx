import { parseInline, parseMarkdown, type MdInline } from './markdown.ts';
import './markdown.css';

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((part, i) => renderPart(part, i))}
    </>
  );
}

function renderPart(part: MdInline, key: number) {
  if (part.code) {
    return (
      <code key={key} className="cm-md-code-inline">
        {part.text}
      </code>
    );
  }
  if (part.bold) return <strong key={key}>{part.text}</strong>;
  return <span key={key}>{part.text}</span>;
}

/**
 * Assistant prose rendering (screenshot 00_44_52): bold lead-ins,
 * bullet lists, and inline-code chips. Paragraph text keeps the
 * 14.5px assistant measure from chat.css.
 */
export default function MarkdownText({ text }: { text: string }) {
  return (
    <div className="cm-assistant-text">
      {parseMarkdown(text).map((block, i) => {
        switch (block.type) {
          case 'h':
            return (
              <p key={i} className="cm-md-h">
                <Inline text={block.text} />
              </p>
            );
          case 'ul':
            return (
              <ul key={i} className="cm-md-list">
                {block.items.map((item, j) => (
                  <li key={j}>
                    <Inline text={item} />
                  </li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={i} className="cm-md-list">
                {block.items.map((item, j) => (
                  <li key={j}>
                    <Inline text={item} />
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
                <Inline text={block.text} />
              </p>
            );
        }
      })}
    </div>
  );
}
