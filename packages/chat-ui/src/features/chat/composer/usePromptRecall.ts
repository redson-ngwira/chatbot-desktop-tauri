import { useRef, type KeyboardEvent, type Dispatch, type SetStateAction } from 'react';
import type { Message } from '../../../shared/types';

// Recalling text never resends a previous message or silently restores its files.
export function usePromptRecall(
  messages: Message[],
  setDraft: Dispatch<SetStateAction<string>>,
  disabled: boolean,
) {
  const session = useRef<{
    prompts: string[];
    index: number;
    original: string;
    value: string;
  } | null>(null);
  return (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const input = event.currentTarget;
    if (
      disabled ||
      event.nativeEvent.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      input.selectionStart !== input.selectionEnd
    )
      return false;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return false;
    let current = session.current;
    if (current && input.value !== current.value) {
      session.current = null;
      current = null;
    }
    if (!current) {
      if (event.key !== 'ArrowUp' || input.value.trim()) return false;
      const prompts = messages
        .filter(
          (message) =>
            message.role === 'user' && message.content.trim() && !message.id.startsWith('pending-'),
        )
        .slice(-100)
        .reverse()
        .map((message) => message.content);
      if (!prompts.length) return false;
      current = { prompts, index: -1, original: input.value, value: input.value };
      session.current = current;
    }
    event.preventDefault();
    current.index = Math.max(
      -1,
      Math.min(current.prompts.length - 1, current.index + (event.key === 'ArrowUp' ? 1 : -1)),
    );
    const value = current.index < 0 ? current.original : current.prompts[current.index];
    current.value = value;
    setDraft(value);
    if (current.index < 0) session.current = null;
    requestAnimationFrame(() => {
      if (input.isConnected) input.setSelectionRange(value.length, value.length);
    });
    return true;
  };
}
