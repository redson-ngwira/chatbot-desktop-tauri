import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronRight } from 'lucide-react';
import { workspace } from '../../shared/graphql/workspace';
import type { SkillDraft } from './state';

export const skillDraftEvent = 'chat:review-skill-draft';
export type SkillDraftReview = { draft: SkillDraft; warnings: string[] };

export default function SkillDraftCard({ markdown }: { markdown: string }) {
  const request = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => request.current?.abort(), []);

  async function review() {
    if (request.current) return;
    const abort = new AbortController();
    request.current = abort;
    setLoading(true);
    setError('');
    try {
      const bytes = new TextEncoder().encode(markdown);
      if (bytes.length > 32000) throw new Error('This draft is too long. Ask for a shorter skill.');
      const data = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
      const preview = await workspace.previewSkillImport('SKILL.md', data, abort.signal);
      if (abort.signal.aborted) return;
      window.dispatchEvent(
        new CustomEvent<SkillDraftReview>(skillDraftEvent, {
          detail: {
            draft: { ...preview.draft, resources: preview.resources ?? [] },
            warnings: preview.warnings,
          },
        }),
      );
    } catch (cause) {
      if (!abort.signal.aborted) setError((cause as Error).message);
    } finally {
      request.current = null;
      if (!abort.signal.aborted) setLoading(false);
    }
  }

  return (
    <div className="skill-draft-card">
      <button type="button" onClick={() => void review()} disabled={loading}>
        <BookOpen size={16} aria-hidden="true" />
        <span>{loading ? 'Opening draft…' : 'Review skill draft'}</span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
