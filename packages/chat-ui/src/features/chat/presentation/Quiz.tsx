import { useId, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Lightbulb, RotateCcw } from 'lucide-react';
import type { PresentationBlock } from '../../../shared/lib/presentation';
import { useInteraction } from './InteractionContext';
import MarkdownContent from '../rendering/MarkdownContent';
export default function Quiz({ block }: { block: PresentationBlock }) {
  const groupName = useId();
  const { state, update } = useInteraction(),
    questions = block.questions ?? [],
    id = block.id!;
  const initial = {
    index: 0,
    answers: questions.map(() => -1),
    revealed: questions.map(() => false),
  };
  const stored = state.blocks[id] ?? initial,
    answers = stored.answers ?? initial.answers,
    revealed = stored.revealed ?? initial.revealed,
    index = Math.min(stored.index ?? 0, questions.length - 1);
  const [hint, setHint] = useState(false),
    [summary, setSummary] = useState(false);
  const q = questions[index];
  if (!q) return null;
  const selected = answers[index],
    checked = revealed[index],
    complete = revealed.every(Boolean),
    score = questions.filter((question, i) => revealed[i] && answers[i] === question.answer).length;
  const save = (patch: Partial<typeof initial>) =>
    update(id, (previous) => ({ ...initial, ...previous, ...patch }));
  const navigate = (next: number) => {
    setHint(false);
    setSummary(false);
    save({ index: next });
  };
  return (
    <section className="visual-quiz" aria-label={block.title}>
      <div className="quiz-heading">
        <span>{block.title}</span>
        <span>{summary ? 'Results' : `Question ${index + 1} of ${questions.length}`}</span>
      </div>
      {summary ? (
        <div className="quiz-results" role="status">
          <h4>
            {score} of {questions.length} correct
          </h4>
          <p>You have completed this practice quiz. Review any question to see its explanation.</p>
          <button type="button" className="secondary-button" onClick={() => navigate(0)}>
            Review answers
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              save(initial);
              setSummary(false);
              setHint(false);
            }}
          >
            <RotateCcw size={14} />
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="quiz-question-heading">
            <div className="quiz-prompt">
              <MarkdownContent content={q.prompt} />
            </div>
            <button
              type="button"
              className="icon-button"
              disabled={!q.hint}
              aria-label={hint ? 'Hide hint' : 'Show hint'}
              aria-pressed={hint}
              onClick={() => setHint((v) => !v)}
            >
              <Lightbulb size={18} />
            </button>
          </div>
          {hint && q.hint && (
            <div className="quiz-hint">
              <MarkdownContent content={q.hint} />
            </div>
          )}
          <fieldset className="quiz-options">
            <legend className="sr-only">Choose one answer</legend>
            {q.options.map((option, i) => (
              <label
                key={i}
                className={`quiz-option ${selected === i ? 'selected' : ''} ${checked && i === q.answer ? 'correct' : ''} ${checked && selected === i && i !== q.answer ? 'incorrect' : ''}`}
              >
                <input
                  type="radio"
                  name={groupName}
                  checked={selected === i}
                  disabled={checked}
                  onChange={() => save({ answers: answers.map((a, j) => (j === index ? i : a)) })}
                />
                <span className="quiz-letter" aria-hidden="true">
                  {String.fromCharCode(65 + i)}
                </span>
                <span>
                  <MarkdownContent content={option} />
                </span>
                {checked && i === q.answer && <Check size={17} aria-label="Correct answer" />}
              </label>
            ))}
          </fieldset>
          {checked && (
            <div className="quiz-feedback" role="status">
              <strong>
                {selected === q.answer
                  ? 'Correct.'
                  : `The correct answer is ${String.fromCharCode(65 + q.answer)}.`}
              </strong>
              <MarkdownContent content={q.explanation} />
            </div>
          )}
          <div className="quiz-footer">
            <button
              type="button"
              className="icon-button"
              disabled={index === 0}
              aria-label="Previous question"
              onClick={() => navigate(index - 1)}
            >
              <ChevronLeft size={18} />
            </button>
            <span>{revealed.filter(Boolean).length} answered</span>
            {!checked ? (
              <button
                type="button"
                className="secondary-button"
                disabled={selected < 0}
                onClick={() =>
                  save({ revealed: revealed.map((value, i) => (i === index ? true : value)) })
                }
              >
                Check answer
              </button>
            ) : index < questions.length - 1 ? (
              <button
                type="button"
                className="secondary-button"
                onClick={() => navigate(index + 1)}
              >
                Next
                <ChevronRight size={15} />
              </button>
            ) : (
              <button
                type="button"
                className="secondary-button"
                disabled={!complete}
                onClick={() => setSummary(true)}
              >
                View results
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
