import { LoaderCircle } from 'lucide-react';
import type { Message } from '../../shared/types';

const activities: Record<string, string> = {
  read_skill: 'Loading a relevant skill',
  read_skill_resource: 'Reading a skill reference',
  web_search: 'Searching the web',
  search_chats: 'Looking through your chats',
  image_search: 'Finding images',
  video_search: 'Finding videos',
  place_search: 'Finding places',
  render_ui: 'Putting your answer together',
  list_sandbox_files: 'Finding available files',
  inspect_workspace_files: 'Checking draft files',
  publish_workspace_files: 'Attaching reviewed files',
  run_sandbox_code: 'Running code',
  create_document: 'Creating your file',
  create_document_illustration: 'Illustrating your file',
  create_image: 'Creating your image',
};

export default function ResponseActivity({ message }: { message?: Message }) {
  const meta = message?.meta;
  if (meta?.imageGeneration || meta?.mode === 'image' || meta?.toolName === 'create_image')
    return null;
  if (message?.content && meta?.toolStatus !== 'running') return null;
  const label =
    meta?.toolStatus === 'running'
      ? meta.mode === 'website' && meta.toolName === 'create_document'
        ? 'Packaging the website'
        : activities[meta.toolName || ''] || 'Working'
      : meta?.searchStatus === 'searching'
        ? 'Searching the web'
        : meta?.mode === 'website' ? 'Preparing the website' : 'Thinking';
  return (
    <div className="response-activity" role="status" aria-live="polite">
      <LoaderCircle size={16} className="spin" aria-hidden="true" />
      <span>
        {label}
        {meta?.searchQuery ? (
          <span className="response-search-query"> {meta.searchQuery}</span>
        ) : (
          <span aria-hidden="true">…</span>
        )}
      </span>
    </div>
  );
}
