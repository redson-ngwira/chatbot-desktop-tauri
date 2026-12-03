interface Props {
  prompt: string;
  running: boolean;
  onRemove: () => void;
}

export default function QueuedFollowUp({ prompt, running, onRemove }: Props) {
  return (
    <section className="code-queued-follow-up" aria-label="Queued follow-up">
      <div>
        <strong>Queued follow-up</strong>
        <p>{prompt}</p>
        <small>{running ? 'Sent before the next model step.' : 'Sent when you continue this task.'}</small>
      </div>
      <button type="button" onClick={onRemove}>Remove</button>
    </section>
  );
}
