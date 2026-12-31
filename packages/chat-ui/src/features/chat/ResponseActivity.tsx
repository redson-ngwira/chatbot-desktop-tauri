import type { Message } from '../../shared/types';

export default function ResponseActivity({ message }: { message?: Message }) {
  const meta = message?.meta;
  const image = meta?.imageGeneration || meta?.mode === 'image' || meta?.toolName === 'create_image';
  const search = meta?.searchStatus === 'searching' || meta?.toolName === 'web_search';
  const label = image ? 'Creating image' : search ? 'Searching' :
    meta?.toolName || meta?.liveActivity?.length ? 'Working' : 'Thinking';
  return (
    <div className="response-activity" role="status" aria-live="polite">
      <span className="reply-pulse" aria-hidden />
      <span>{label}</span>
    </div>
  );
}
