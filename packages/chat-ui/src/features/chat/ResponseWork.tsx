import { Check, ChevronRight, CircleAlert, Clock3, LoaderCircle } from 'lucide-react';
import type { ResponseWork as Work } from '../../shared/types';
import './response-work.css';
const labels: Record<string, string> = {
  web_search: 'Search the web',
  image_search: 'Find images',
  video_search: 'Find videos',
  place_search: 'Find places',
  search_chats: 'Search past chats',
  read_skill: 'Read a skill',
  read_skill_resource: 'Read a skill reference',
  list_sandbox_files: 'Find available files',
  inspect_workspace_files: 'Check draft files',
  publish_workspace_files: 'Attach reviewed files',
  run_sandbox_code: 'Run code',
  create_document: 'Create a document',
  create_document_illustration: 'Illustrate a document',
  create_image: 'Create an image',
  render_ui: 'Prepare interactive content',
  read_work_file: 'Read a source file',
  website_retry: 'Retry with a smaller website',
};
export default function ResponseWork({
  value,
  responseStatus,
  live,
  durationMs,
  mode,
}: {
  value?: Work | null;
  responseStatus?: string;
  live?: Work['steps'];
  durationMs?: number;
  mode?: string;
}) {
  const recorded = live ?? value?.steps;
  const steps = Array.isArray(recorded)
    ? recorded.filter(
        (step) => step && typeof step.tool === 'string' && typeof step.status === 'string',
      )
    : [];
  if (!steps.length) return null;
  const running = responseStatus === 'streaming';
  const current = steps.slice().reverse().find((step) => step.status === 'running');
  const seconds = typeof durationMs === 'number' && durationMs > 0 ? Math.max(1, Math.round(durationMs / 1000)) : 0;
  const elapsed = seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
  const label = (tool: string) =>
    mode === 'website' && tool === 'create_document' ? 'Package the website' : labels[tool] ?? 'Use a connected tool';
  const pending = current ? label(current.tool) : mode === 'website' ? 'Preparing the website' : 'Preparing the reply';
  function stepStatus(tool: string, status: string) {
    if (status === 'error' || status === 'failed') {
      return mode === 'website' && tool === 'create_document' ? 'Couldn’t package this attempt' : 'Failed';
    }
    if (status === 'complete' || status === 'success') return 'Done';
    if (status === 'running') return running ? 'In progress' : 'Started';
    return status.replaceAll('_', ' ');
  }
  return (
    <details className="response-work">
      <summary>
        {running ? <LoaderCircle size={14} className="spin" aria-hidden /> : <ChevronRight size={14} className="response-work-chevron" aria-hidden />}
        {running ? pending : responseStatus === 'error' || value?.outcome === 'error'
          ? 'Work interrupted'
          : responseStatus === 'stopped' || value?.outcome === 'cancelled'
            ? 'Work stopped'
            : 'Activity'}{' '}
        <span>
          {running || !seconds ? `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}` : elapsed}
        </span>
      </summary>
      <ol>
        {steps.slice(0, 100).map((step, index) => (
          <li key={`${index}:${step.tool}`}>
            {['complete', 'success', 'cached'].includes(step.status) ? (
              <Check size={15} aria-hidden />
            ) : ['error', 'failed', 'unavailable', 'timeout'].includes(step.status) ? (
              <CircleAlert size={15} aria-hidden />
            ) : (
              <Clock3 size={15} aria-hidden />
            )}
            <span>
              {label(step.tool)}
              <small>
                {stepStatus(step.tool, step.status)}
                {step.cached ? ' · Reused result' : ''}
                {step.durationMs > 0 ? ` · ${(step.durationMs / 1000).toFixed(1)}s` : ''}
              </small>
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}
