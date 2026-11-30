import { Info } from 'lucide-react';
import type { Message } from '../../shared/types';
import { modelLabel } from '../../shared/lib/api';

export default function ResponseDetails({ message }: { message: Message }) {
  return (
    <details className="response-details">
      <summary aria-label="Response information" title="Response information">
        <Info size={15} />
      </summary>
      <ResponseFacts message={message} />
    </details>
  );
}

export function ResponseFacts({ message }: { message: Message }) {
  const meta = message.meta;
  return (
    <dl className="response-facts">
      {!!meta?.fallbackFrom && (
        <div>
          <dt>Backup routing</dt>
          <dd>{meta.fallbackFrom}</dd>
        </div>
      )}
      {!!meta?.routeAttempts && (
        <div>
          <dt>Provider attempts</dt>
          <dd>{meta.routeAttempts}</dd>
        </div>
      )}
      <div>
        <dt>Model</dt>
        <dd>{modelLabel(meta?.actualModel || message.model)}</dd>
      </div>
      {!!meta?.memoryIds?.length && (
        <div>
          <dt>Saved memories used as context</dt>
          <dd>{meta.memoryIds.length}</dd>
        </div>
      )}
      {meta?.provider && (
        <div>
          <dt>Provider</dt>
          <dd>{meta.provider}</dd>
        </div>
      )}
      {meta?.webSearch && (
        <div>
          <dt>Web search</dt>
          <dd>
            {meta.searchStatus === 'complete'
              ? 'Completed'
              : meta.searchStatus === 'partial'
                ? 'Partial results'
                : meta.searchStatus === 'error'
                  ? 'Unavailable'
                  : meta.searchStatus === 'empty'
                    ? 'No results'
                    : meta.searchStatus === 'unused'
                      ? 'Not needed for this response'
                      : 'Enabled'}
          </dd>
        </div>
      )}
      {!!meta?.durationMs && (
        <div>
          <dt>Response time</dt>
          <dd>{(meta.durationMs / 1000).toFixed(1)} seconds</dd>
        </div>
      )}
      {!!meta?.outputTokens && (
        <div>
          <dt>Output tokens</dt>
          <dd>{meta.outputTokens.toLocaleString()}</dd>
        </div>
      )}
    </dl>
  );
}
