import type { ContextCheckpoint } from '../context/checkpoint';

export default function ContextCheckpointPanel({ checkpoint }: { checkpoint: ContextCheckpoint }) {
  return (
    <details className="code-context-checkpoint">
      <summary>Model context checkpoint</summary>
      <p>Earlier messages remain in the task. Code uses this checkpoint to resume and may shorten it to fit the selected model.</p>
      <pre>{checkpoint.text}</pre>
    </details>
  );
}
