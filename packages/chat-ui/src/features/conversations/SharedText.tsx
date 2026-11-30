'use client';

import remarkGfm from 'remark-gfm';
import MathMarkdown from '../chat/rendering/MathMarkdown';
import { prepareMarkdown } from '../chat/rendering/prepareMarkdown';

export function SharedText({ content }: { content: string }) {
  return (
    <div className="markdown">
      <MathMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{ img: () => null, a: ({ children }) => <span>{children}</span> }}
      >
        {prepareMarkdown(content).text}
      </MathMarkdown>
    </div>
  );
}
