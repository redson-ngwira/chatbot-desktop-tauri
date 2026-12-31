import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { api } from '../../shared/lib/api';
import type { Chat, Message, ResponseWork } from '../../shared/types';

const HighlightedCode = lazy(() => import('./HighlightedCode'));
type Step = NonNullable<ResponseWork['steps']>[number];
type Script = Step & { language: 'python' | 'javascript'; code: string };
function scripts(steps: Step[]) {
  return steps.filter((step): step is Script =>
    step.tool === 'run_sandbox_code' && step.status === 'complete' &&
    (step.language === 'python' || step.language === 'javascript') &&
    typeof step.code === 'string' && step.code.length > 0);
}

export default function ExecutionCode({ message, conversationId }: {
  message: Message;
  conversationId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<Script[]>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const steps = message.meta?.liveActivity ?? message.meta?.orchestration?.steps ?? message.meta?.work?.steps ?? [];
  const local = scripts(steps);
  const visible = local.length ? local : saved;
  const recorded = steps.some(step => step.tool === 'run_sandbox_code' && step.status === 'complete');
  const fetchSource = open && recorded && !visible && !!conversationId && message.status !== 'streaming';
  const content = useRef(message.content);
  content.current = message.content;
  useEffect(() => {
    if (!fetchSource || !conversationId) return;
    const controller = new AbortController();
    setError(false);
    void api<Chat>('/conversations/' + encodeURIComponent(conversationId), { signal: controller.signal })
      .then(chat => {
        if (controller.signal.aborted) return;
        const source = chat.messages.find(row => row.id === message.id && row.content === content.current &&
          (row.versionCount ?? 1) === (message.versionCount ?? 1));
        setSaved(scripts(source?.meta?.orchestration?.steps ?? []));
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [fetchSource, conversationId, message.id, message.versionCount, attempt]);
  if (!recorded || (!local.length && (!conversationId || message.status === 'streaming'))) return null;
  return (
    <details className="execution-code" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary><ChevronRight size={14} aria-hidden />{open ? 'Hide code' : 'View code'}</summary>
      {open && (
        <div className="execution-source">
          {visible?.map((script, index) => (
            <Suspense key={index} fallback={<pre>{script.code}</pre>}>
              <HighlightedCode language={script.language} text={script.code} />
            </Suspense>
          ))}
          {visible?.length === 0 && <p>Code wasn’t retained for this reply.</p>}
          {!visible && (error
            ? <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry loading code</button>
            : <p role="status">Loading code…</p>)}
        </div>
      )}
    </details>
  );
}
