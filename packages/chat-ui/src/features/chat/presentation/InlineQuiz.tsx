import { useId, useRef } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type { PresentationBlock } from '../../../shared/lib/presentation';
import { useInteraction } from './InteractionContext';
import MarkdownContent from '../rendering/MarkdownContent';
export default function InlineQuiz({ block }: { block: PresentationBlock }) {
  const instance = useId(),
    result = useRef<HTMLDivElement>(null),
    { state, update } = useInteraction(),
    id = block.id!,
    questions = block.questions ?? [];
  const initial = {
      index: 0,
      answers: questions.map(() => -1),
      revealed: questions.map(() => false),
    },
    stored = state.blocks[id] ?? initial,
    answers = stored.answers ?? initial.answers,
    revealed = stored.revealed ?? initial.revealed;
  const checked = questions.length > 0 && revealed.every(Boolean),
    ready = answers.length === questions.length && answers.every((a) => a >= 0),
    score = questions.filter((q, i) => answers[i] === q.answer).length;
  return (
    <section className="inline-quiz" aria-label={block.title}>
      <header>
        <h3>{block.title}</h3>
        <span>{questions.length} questions</span>
      </header>
      <div className="inline-quiz-questions">
        {questions.map((q, index) => (
          <fieldset key={index}>
            <legend className="sr-only">
              {index + 1}. {q.prompt}
            </legend>
            <div className="inline-quiz-prompt" aria-hidden="true">
              <span>{index + 1}.</span>
              <MarkdownContent content={q.prompt} />
            </div>
            {q.options.map((option, i) => (
              <label
                key={i}
                className={`inline-quiz-option ${revealed[index] && q.answer === i ? 'correct' : ''} ${revealed[index] && answers[index] === i && q.answer !== i ? 'incorrect' : ''}`}
              >
                <input
                  type="radio"
                  name={`${instance}-${index}`}
                  checked={answers[index] === i}
                  disabled={revealed[index]}
                  onChange={() =>
                    update(id, (previous) => ({
                      ...initial,
                      ...previous,
                      answers: (previous.answers ?? initial.answers).map((a, j) =>
                        j === index ? i : a,
                      ),
                    }))
                  }
                />
                <MarkdownContent content={option} />
                {revealed[index] && q.answer === i && (
                  <Check size={16} aria-label="Correct answer" />
                )}
              </label>
            ))}
            {q.hint && !revealed[index] && (
              <details className="inline-quiz-hint">
                <summary>Hint</summary>
                <MarkdownContent content={q.hint} />
              </details>
            )}
            {revealed[index] && (
              <div className="inline-quiz-explanation">
                <strong>
                  {answers[index] === q.answer
                    ? 'Correct.'
                    : `Correct answer: ${q.options[q.answer]}`}
                </strong>
                <MarkdownContent content={q.explanation} />
              </div>
            )}
          </fieldset>
        ))}
      </div>
      {checked ? (
        <div className="inline-quiz-result" role="status" ref={result} tabIndex={-1}>
          <strong>
            {score} of {questions.length} correct
          </strong>
          <button type="button" className="secondary-button" onClick={() => update(id, initial)}>
            <RotateCcw size={14} />
            Try again
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="inline-quiz-check"
          disabled={!ready}
          onClick={() => {
            update(id, (previous) => ({
              ...initial,
              ...previous,
              revealed: questions.map(() => true),
            }));
            requestAnimationFrame(() => result.current?.focus());
          }}
        >
          Check answers
        </button>
      )}
    </section>
  );
}
