// Streaming assistant prose at the Code surface (C-02/C-22/C-25;
// C-26 Code-local fallback bounds). Committed blocks (all but the
// trailing two) render once, memoised by content, so a later chunk
// never rewrites them and a reader selection survives re-render.
// The mutable tail re-renders with streaming=true; settle heals via
// one full parse. Prose stays out of live regions (the activity
// label is errors-owned); the streaming article keeps
// aria-label="Streaming response". Markdown comes from the shared
// chat-ui renderer — packages/chat-ui is NOT edited here (B-UI:
// the C-26 shared-renderer items stay blocked on the website sync).

import { memo, useMemo } from 'react';
import { MarkdownContent } from '@workspace/chat-ui';
import { splitProseBlocks, tailCommitSplit } from './steps.ts';

/** >100k chars drops to the plain fallback (C-26b bound, local). */
export const PLAIN_FALLBACK_CHARS = 100_000;
/** Math blocks over this render as source while streaming (C-26b). */
export const MATH_SOURCE_FALLBACK_CHARS = 8_192;

const CommittedBlock = memo(function CommittedBlock(props: { text: string }) {
  return <MarkdownContent content={props.text} streaming={false} />;
});

function isOversizedMath(text: string): boolean {
  return text.length > MATH_SOURCE_FALLBACK_CHARS && text.includes('$$');
}

export interface ProseStreamProps {
  text: string;
  streaming?: boolean;
  /** Frozen partial output on stop (C-22): caption follows the prose. */
  interrupted?: boolean;
  messageId?: string;
}

/** Pure-enough bound check, exported for the fallback tests via tsc. */
export function proseFallbackKind(text: string, streaming: boolean): 'plain' | 'markdown' {
  if (text.length > PLAIN_FALLBACK_CHARS) return 'plain';
  void streaming;
  return 'markdown';
}

export function ProseStream(props: ProseStreamProps) {
  const { text, streaming = false, interrupted = false } = props;
  const blocks = useMemo(() => splitProseBlocks(text), [text]);
  if (text.length > PLAIN_FALLBACK_CHARS) {
    return (
      <div className="cm-conv-prose" data-message-id={props.messageId}
        aria-label={streaming ? 'Streaming response' : undefined}>
        <pre className="cm-conv-prose-plain">{text}</pre>
        {interrupted ? <p className="cm-conv-interrupted">Interrupted</p> : null}
      </div>
    );
  }
  if (!streaming) {
    return (
      <div className="cm-conv-prose" data-message-id={props.messageId}>
        <MarkdownContent content={text} streaming={false} />
        {interrupted ? <p className="cm-conv-interrupted">Interrupted</p> : null}
      </div>
    );
  }
  const { committed, mutable } = tailCommitSplit(blocks);
  const tailText = mutable.join('\n\n');
  return (
    <div className="cm-conv-prose" data-message-id={props.messageId}
      aria-label="Streaming response">
      {committed.map((block, i) => (
        <CommittedBlock key={`${i}:${block.length}:${block.slice(0, 24)}`} text={block} />
      ))}
      {isOversizedMath(tailText) ? (
        <pre className="cm-conv-prose-plain">{tailText}</pre>
      ) : (
        <MarkdownContent content={tailText} streaming />
      )}
      {interrupted ? <p className="cm-conv-interrupted">Interrupted</p> : null}
    </div>
  );
}
