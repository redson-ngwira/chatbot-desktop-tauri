// Fixture plan-block renderer for the non-Tauri preview mode of
// PlanDocPane (hand-tokenized blocks; real plans render markdown
// through MarkdownText). Extracted for the file-size ratchet.
import type { PlanBlock } from './fixtures.ts';

export function renderPlanBlock(block: PlanBlock, i: number) {
  switch (block.kind) {
    case 'h2':
      return <h2 key={i}>{block.text}</h2>;
    case 'p':
      return <p key={i}>{block.text}</p>;
    case 'ol':
      return (
        <ol key={i}>
          {block.items.map((item) => (
            <li key={item.lead}>
              <strong>{item.lead}</strong>
              {item.rest}
            </li>
          ))}
        </ol>
      );
    case 'code':
      return (
        <div className="rp-plan-code" key={i}>
          {block.lines.map((line, li) => (
            <div key={li}>
              {line.map((tok, ti) => (
                <span key={ti} className={tok.c ? `rp-tok-${tok.c}` : undefined}>{tok.text}</span>
              ))}
              {line.length === 0 ? ' ' : null}
            </div>
          ))}
        </div>
      );
  }
}

