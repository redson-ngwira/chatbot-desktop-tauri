import type { Turn } from '../types';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export const utf8Bytes = (value: string) => encoder.encode(value).length;
export const jsonBytes = (value: unknown) => utf8Bytes(JSON.stringify(value));

export function clip(text: string, limit: number): string {
  const bytes = encoder.encode(text);
  if (bytes.length <= limit) return text;
  const marker = '\n[excerpt shortened]\n';
  const available = Math.max(0, limit - marker.length - 6);
  const head = Math.floor(available * 0.64);
  const tail = available - head;
  return decoder.decode(bytes.subarray(0, head)) + marker + decoder.decode(bytes.subarray(bytes.length - tail));
}

function compactArguments(raw: string) {
  if (utf8Bytes(raw) <= 1400) return raw;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    const excerpts: Record<string, string | number | boolean> = {};
    for (const name of ['path', 'directory', 'query', 'check', 'program', 'startLine', 'lineCount', 'includeProposals']) {
      const value = parsed?.[name];
      if (typeof value === 'string') excerpts[name] = clip(value, 160);
      if (typeof value === 'number' || typeof value === 'boolean') excerpts[name] = value;
    }
    return JSON.stringify({
      ...excerpts,
      historyNote: 'Large arguments were omitted. Read the current file or Review before editing again.',
    });
  } catch {
    return '{"historyNote":"Earlier tool arguments were unavailable."}';
  }
}

export function compactTurn(turn: Turn): Turn {
  if (turn.role === 'user') return { ...turn, content: clip(turn.content, 4000) };
  return {
    ...turn,
    content: clip(turn.content, 2600),
    calls: turn.calls?.map((call) => ({ ...call, arguments: compactArguments(call.arguments) })),
  };
}
