import type { Turn } from '../../bridge/types';

/* --------------------------------------------------------------- byte sizes */

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export const utf8Bytes = (value: string) => encoder.encode(value).length;
export const jsonBytes = (value: unknown) => utf8Bytes(JSON.stringify(value));

/** Clip `text` to `limit` UTF-8 bytes, keeping head and tail around a marker. */
export function clip(text: string, limit: number): string {
  const bytes = encoder.encode(text);
  if (bytes.length <= limit) return text;
  if (limit < 30) return decoder.decode(bytes.subarray(0, Math.max(0, limit - 3)));
  const marker = '\n[excerpt shortened]\n';
  const available = Math.max(0, limit - marker.length - 6);
  const head = Math.floor(available * 0.64);
  const tail = available - head;
  return decoder.decode(bytes.subarray(0, head)) + marker + decoder.decode(bytes.subarray(bytes.length - tail));
}

function compactArguments(raw: string, limit: number) {
  if (utf8Bytes(raw) <= limit) return raw;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    const excerpts: Record<string, string | number | boolean> = {};
    for (const name of ['path', 'directory', 'query', 'check', 'program', 'startLine', 'lineCount', 'includeProposals']) {
      const value = parsed?.[name];
      if (typeof value === 'string') excerpts[name] = clip(value, 160);
      if (typeof value === 'number' || typeof value === 'boolean') excerpts[name] = value;
    }
    const summary = JSON.stringify({
      ...excerpts,
      historyNote: 'Large arguments were omitted. Review the project before editing again.',
    });
    return utf8Bytes(summary) <= limit ? summary : '{}';
  } catch {
    return '{"historyNote":"Earlier tool arguments were unavailable."}';
  }
}

export function compactTurn(turn: Turn, target = 4000): Turn {
  if (turn.role === 'user') return { ...turn, content: clip(turn.content, target) };
  const callBudget = Math.min(1400, Math.floor(target / Math.max(2, 2 * (turn.calls?.length ?? 0))));
  return {
    ...turn,
    content: clip(turn.content, Math.min(2600, Math.floor(target / 2))),
    calls: turn.calls?.map((call) => ({ ...call, arguments: compactArguments(call.arguments, callBudget) })),
  };
}
