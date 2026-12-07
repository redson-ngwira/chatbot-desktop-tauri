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
  /** Multi-select (C-47): clicks toggle; nothing answers until Send. */
  multiSelect?: boolean;
}

export interface QuestionCardProps {
  request: QuestionRequest;
  onAnswer(answer: string): void;
  /** Id-shaped answer (multi-select path); falls back to onAnswer labels. */
  onAnswerIds?(answer: { selectedOptionIds: string[]; optionIds?: string[]; text?: string }): void;
  /** Esc = skip, declared: no answer recorded, never "continue". */
  onSkip?(): void;
}

export function QuestionCard(props: QuestionCardProps) {
  const { request } = props;
  const [selected, setSelected] = useState(0);
  const [multiIds, setMultiIds] = useState<string[]>([]);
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
  const toggleMulti = (id: string): void => {
    setMultiIds((ids) => (ids.includes(id) ? ids.filter((s) => s !== id) : [...ids, id]));
  };
  const submitMulti = useCallback((): void => {
    const text = other.trim() !== '' ? other : undefined;
    if (props.onAnswerIds !== undefined) {
      props.onAnswerIds({
        selectedOptionIds: [...multiIds], optionIds: [...multiIds],
        ...(text !== undefined ? { text } : {}),
      });
      return;
    }
    const labels = request.choices.filter((c) => multiIds.includes(c.id)).map((c) => c.label);
    if (text !== undefined) labels.push(text);
    if (labels.length > 0) props.onAnswer(labels.join(', '));
  }, [multiIds, other, props, request.choices]);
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
      const choice = request.choices[Number(e.key) - 1];
      if (request.multiSelect === true && choice !== undefined) toggleMulti(choice.id);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (request.multiSelect === true) submitMulti(); else submit();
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
            aria-selected={request.multiSelect === true ? multiIds.includes(choice.id) : selected === i}
            className={`cm-conv-decision-option${(request.multiSelect === true ? multiIds.includes(choice.id) : selected === i) ? ' cm-conv-selected' : ''}`}
            onClick={() => {
              setSelected(i);
              if (request.multiSelect === true) toggleMulti(choice.id);
              else props.onAnswer(choice.label);
            }}>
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
            <button type="button" className="cm-conv-mini" onClick={() => (request.multiSelect === true ? submitMulti() : submit())}>Send answer</button>
          </span>
        ) : null}
      </div>
      {request.multiSelect === true && multiIds.length > 0 ? (
        <button type="button" className="cm-conv-mini" onClick={submitMulti}>
          Send answer ({multiIds.length} selected)
        </button>
      ) : null}
      <p className="cm-conv-note">↑/↓ move · digits select · Enter answers · Esc skips (no answer recorded)</p>
    </div>
  );
}
