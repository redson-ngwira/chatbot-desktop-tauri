import { useEffect, useState } from 'react';

export const PLACEHOLDER_TIPS = [
  'Plan, Build, / for skills, @ for context',
  'Describe the change you want…',
  'Message… @ for context, / for commands',
] as const;

export function useRotatingTip(active: boolean): string {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(
      () => setIndex((i) => (i + 1) % PLACEHOLDER_TIPS.length),
      5000,
    );
    return () => window.clearInterval(id);
  }, [active]);
  return PLACEHOLDER_TIPS[index] ?? PLACEHOLDER_TIPS[0];
}

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult:
    | ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
    | null;
  start: () => void;
}

export function speechRecognitionAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)
  );
}

export function startDictation(onText: (transcript: string) => void): boolean {
  const w = window as unknown as {
    SpeechRecognition?: new () => RecognitionLike;
    webkitSpeechRecognition?: new () => RecognitionLike;
  };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return false;
  const recognition = new Ctor();
  recognition.lang = window.navigator.language;
  recognition.interimResults = false;
  recognition.onresult = (ev) => {
    const spoken = ev.results[0]?.[0]?.transcript ?? '';
    if (spoken.trim()) onText(spoken.trim());
  };
  recognition.start();
  return true;
}
