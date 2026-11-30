import { useId, useState } from 'react';
import type { PresentationBlock } from '../../../shared/lib/presentation';
import { useInteraction } from './InteractionContext';
import { requestFollowUp } from './followUp';

export default function ChoiceForm({ block }: { block: PresentationBlock }) {
  const { conversationId, readOnly } = useInteraction();
  const id = useId();
  const choices = block.choices ?? [];
  const [selected, setSelected] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const unavailable = readOnly || !conversationId;
  return (
    <form
      className="visual-choice-form"
      aria-label={block.title}
      onSubmit={(event) => {
        event.preventDefault();
        if (unavailable || submitted || choices.some((_, i) => selected[i] === undefined)) return;
        const content = `${block.title}\n\n${choices.map((q, i) => `${q.prompt}: ${q.options[selected[i]]}`).join('\n')}`;
        const accepted = requestFollowUp({ conversationId, content });
        setSubmitted(accepted);
        setError(
          accepted ? '' : 'Finish your current message or close the open panel, then try again.',
        );
      }}
    >
      <h3>{block.title}</h3>
      {choices.map((question, i) => (
        <fieldset key={i} disabled={unavailable || submitted}>
          <legend>{question.prompt}</legend>
          {question.options.map((option, j) => (
            <label key={j} className={selected[i] === j ? 'selected' : ''}>
              <input
                type="radio"
                name={`${id}-${i}`}
                value={j}
                checked={selected[i] === j}
                onChange={() => {
                  setSelected((previous) => ({ ...previous, [i]: j }));
                  setError('');
                }}
              />
              <span>{option}</span>
            </label>
          ))}
        </fieldset>
      ))}
      {unavailable ? (
        <p className="field-help">
          These choices are available when the original conversation is ready to continue.
        </p>
      ) : (
        <button
          type="submit"
          className="primary"
          disabled={submitted || choices.some((_, i) => selected[i] === undefined)}
        >
          {submitted ? 'Sent to chat' : 'Explore these choices'}
        </button>
      )}
      {error && (
        <p role="status" className="field-help">
          {error}
        </p>
      )}
      {!unavailable && !submitted && (
        <p className="field-help">Sends your selected choices as the next message.</p>
      )}
    </form>
  );
}
