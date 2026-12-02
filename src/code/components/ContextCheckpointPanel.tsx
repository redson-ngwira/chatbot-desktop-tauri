import type { ContextCheckpoint } from '../context/checkpoint';

export default function ContextCheckpointPanel({ checkpoint }: { checkpoint: ContextCheckpoint }) {
  return (
    <details className="code-context-checkpoint">
      <summary>Model context checkpoint</summary>
      <p>Earlier messages remain in the task. This is the context sent in their place.</p>
      <pre>{checkpoint.text}</pre>
    </details>
  );
}
