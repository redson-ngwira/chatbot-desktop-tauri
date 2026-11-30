import { Check, CircleAlert, Clock3, Wrench } from 'lucide-react';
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
  create_document: 'Create a document',
  create_document_illustration: 'Illustrate a document',
  create_image: 'Create an image',
  render_ui: 'Prepare interactive content',
};
export default function ResponseWork({
  value,
  responseStatus,
}: {
  value?: Work | null;
  responseStatus?: string;
}) {
  const steps = Array.isArray(value?.steps)
    ? value.steps.filter(
        (step) => step && typeof step.tool === 'string' && typeof step.status === 'string',
      )
    : [];
  if (!steps.length) return null;
  return (
    <details className="response-work">
      <summary>
        <Wrench size={14} aria-hidden />
        {responseStatus === 'error' || value?.outcome === 'error'
          ? 'Work interrupted'
          : responseStatus === 'stopped' || value?.outcome === 'cancelled'
            ? 'Work stopped'
            : 'Tool activity'}{' '}
        <span>
          {steps.length} tool {steps.length === 1 ? 'step' : 'steps'}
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
              {labels[step.tool] ?? step.tool.replaceAll('_', ' ')}
              <small>
                {step.status.replaceAll('_', ' ')}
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
