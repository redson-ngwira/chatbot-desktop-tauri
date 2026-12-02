import type { Turn } from './types';

const textEncoder = new TextEncoder();
const byteSize = (value: unknown) => textEncoder.encode(JSON.stringify(value)).length;
const ENTRY_LIMIT = 76;
const BYTE_LIMIT = 156_000;

function excerpt(value: string, size: number) {
  if (value.length <= size) return value;
  const start = Math.floor(size * 0.6);
  return (
    value.slice(0, start) +
    '\n[excerpt shortened for this request]\n' +
    value.slice(-(size - start))
  );
}

function shortenArguments(argumentsJSON: string) {
  if (byteSize(argumentsJSON) <= 2_400) return argumentsJSON;
  try {
    const parsed = JSON.parse(argumentsJSON) as Record<string, unknown>;
    const path = typeof parsed.path === 'string' ? excerpt(parsed.path, 400) : undefined;
    return JSON.stringify({
      path,
      context: 'Tool arguments shortened. Inspect the current file or tool result if needed.',
    });
  } catch {
    return '{"context":"Earlier tool arguments were unavailable."}';
  }
}

function shorten(turn: Turn): Turn {
  if (turn.role === 'user') return turn;
  return {
    ...turn,
    content: excerpt(turn.content, 2_400),
    calls: turn.calls?.map((call) => ({ ...call, arguments: shortenArguments(call.arguments) })),
  };
}

export function modelHistory(turns: Turn[]) {
  if (turns.length <= ENTRY_LIMIT && byteSize(turns) < BYTE_LIMIT)
    return { turns, compacted: false };

  let latest = turns.length - 1;
  while (latest > 0 && turns[latest].role !== 'user') latest--;
  let start = latest;
  const tail = turns.slice(latest).map(shorten);
  // Remove only complete assistant/tool rounds from the beginning of the active task.
  while (tail.length > ENTRY_LIMIT - 2 || byteSize(tail) > BYTE_LIMIT - 6_000) {
    const assistant = tail.findIndex((turn) => turn.role === 'assistant');
    if (assistant < 0) break;
    let end = assistant + 1;
    while (tail[end]?.role === 'tool') end++;
    tail.splice(assistant, end - assistant);
  }

  for (let last = latest - 1; last >= 0;) {
    let first = last;
    while (first >= 0 && turns[first].role !== 'user') first--;
    if (first < 0) break;
    const prior = turns.slice(first, last + 1).map(shorten);
    if (
      tail.length + prior.length > ENTRY_LIMIT - 1 ||
      byteSize(tail) + byteSize(prior) > BYTE_LIMIT - 6_000
    )
      break;
    tail.unshift(...prior);
    start = first;
    last = first - 1;
  }

  if (start > 0) {
    const earlier = turns.slice(0, start);
    const firstTask = earlier.find((turn) => turn.role === 'user')?.content ?? '';
    const latestReport =
      earlier
        .slice()
        .reverse()
        .find((turn) => turn.role === 'assistant' && turn.content)?.content ?? '';
    tail.unshift({
      role: 'user',
      content:
        'Earlier conversation context was shortened. Use the latest user request as the current task.\n' +
        'Original request excerpt: ' +
        excerpt(firstTask, 500) +
        '\nPrevious assistant report excerpt, which may need verification: ' +
        excerpt(latestReport, 850),
    });
  }

  return { turns: tail, compacted: true };
}
