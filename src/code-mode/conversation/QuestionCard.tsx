// Question variant of the decision surface (C-47; split from
// DecisionCard.tsx for the file-size budget): numbered choices +
// Other free text, blocking vs non-blocking labelled, optional
// auto-continue countdown shown (host owns expiry — this card
// never auto-answers). Digits select, never confirm; Esc skips
// with no answer recorded, never interpreted as continue.

import { useCallback, useEffect, useState } from 'react';
import { guardKey } from './SubmitPlanner.ts';

// --- Question variant (C-47) ------------------------------------------

export interface QuestionRequest {
  callId: string;
  question: string;
  choices: { id: string; label: string }[];
  blocking: boolean;
  allowOther?: boolean;
  autoContinueSeconds?: number;
}

export interface QuestionCardProps {
  request: QuestionRequest;
  onAnswer(answer: string): void;
  /** Esc = skip, declared: no answer recorded, never "continue". */
  onSkip?(): void;
}

export function QuestionCard(props: QuestionCardProps) {
  const { request } = props;
  const [selected, setSelected] = useState(0);
  const [other, setOther] = useState('');
  const [remaining, setRemaining] = useState(request.autoContinueSeconds);
  useEffect(() => {
    if (request.autoContinueSeconds === undefined) return;
    const timer = window.setInterval(
      () => setRemaining((r) => (r !== undefined && r > 0 ? r - 1 : r)), 1000);
    return () => window.clearInterval(timer);
  }, [request.autoContinueSeconds]);
  const otherIndex = request.choices.length;
  const isOther = selected === otherIndex && request.allowOther === true;
  const submit = useCallback((): void => {
    if (isOther) { if (other.trim() !== '') props.onAnswer(other); return; }
    const choice = request.choices[selected];
    if (choice !== undefined) props.onAnswer(choice.label);
  }, [isOther, other, props, request.choices, selected]);
  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.defaultPrevented) return;
    const inField = (e.target as HTMLElement).tagName === 'INPUT';
    if (!guardKey({
      key: e.key, isComposing: e.nativeEvent.isComposing,
      keyCode: e.nativeEvent.keyCode, repeat: e.repeat,
    }).allowed) return;
    if (e.key === 'Escape') { e.preventDefault(); props.onSkip?.(); return; }
    if (inField) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const max = request.allowOther === true ? otherIndex : request.choices.length - 1;
      setSelected((s) => Math.min(max, Math.max(0, s + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (/^[1-9]$/.test(e.key)) {
      e.preventDefault();
      setSelected(Number(e.key) - 1); // select only, never confirm
    } else if (e.key === 'Enter') {
      e.preventDefault(); submit();
    }
  };
  return (
    <div className="cm-conv-decision cm-conv-question" role="group"
      aria-label="Question" onKeyDown={onKeyDown}>
      <p className="cm-conv-decision-prompt"><strong>{request.question}</strong></p>
      <p className="cm-conv-note">
        {request.blocking
          ? 'Blocking — the turn waits for your answer.'
          : 'Non-blocking — the agent keeps working; your answer joins when it arrives.'}
        {remaining !== undefined
          ? ` Auto-continues in ${remaining}s if unanswered (60s / 5m / 10m presets).` : ''}
      </p>
      <div className="cm-conv-decision-options" role="listbox" aria-label="Choices">
        {request.choices.map((choice, i) => (
          <button key={choice.id} type="button" role="option"
            aria-selected={selected === i}
            className={`cm-conv-decision-option${selected === i ? ' cm-conv-selected' : ''}`}
            onClick={() => { setSelected(i); props.onAnswer(choice.label); }}>
            <span className="cm-conv-decision-key">{i + 1}</span>
            <span><strong>{choice.label}</strong></span>
          </button>
        ))}
        {request.allowOther === true ? (
          <span className={`cm-conv-decision-option${isOther ? ' cm-conv-selected' : ''}`}>
            <span className="cm-conv-decision-key">{otherIndex + 1}</span>
            <label>Other
              <input value={other} placeholder="Type your answer"
                onFocus={() => setSelected(otherIndex)}
                onChange={(e) => setOther(e.target.value)} />
            </label>
            <button type="button" className="cm-conv-mini" onClick={submit}>Send answer</button>
          </span>
        ) : null}
      </div>
      <p className="cm-conv-note">↑/↓ move · digits select · Enter answers · Esc skips (no answer recorded)</p>
    </div>
  );
}
