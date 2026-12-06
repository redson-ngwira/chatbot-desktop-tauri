import type { ProjectContext, Turn } from '../../bridge/types';
import type { ContextCheckpoint } from './checkpoint';
import { checkpointFor } from './checkpoint';
import { clip, compactTurn, jsonBytes, utf8Bytes } from './textLimits';

/** Model catalog entry (account catalogs may omit the token estimate). */
export interface CodingModel {
  id: string;
  label?: string;
  inputTokens?: number;
}

export interface HistoryLimits {
  entries: number;
  wireBytes: number;
  promptBytes: number;
}

/* ------------------------------------------------------------------- limits */

const accountLimits: HistoryLimits = { entries: 74, wireBytes: 148_000, promptBytes: 60_000 };
const localLimits: HistoryLimits = { entries: 54, wireBytes: 68_000, promptBytes: 20_000 };

export function historyLimits(
  local: boolean,
  inputTokens: number | undefined,
  project?: ProjectContext,
): HistoryLimits {
  const transport = local ? localLimits : accountLimits;
  if (!inputTokens || !Number.isSafeInteger(inputTokens) || inputTokens < 1) return transport;
  // Bound the transport independently of the estimate. Provider tokenizers
  // differ, so keep a byte allowance for the tool schema and system messages.
  const sources = [...(project?.instructions ?? []), ...(project?.files ?? [])];
  const sourceBytes = sources.reduce((sum, source) =>
    sum + utf8Bytes(source.text) + utf8Bytes(source.path) + 80, 0);
  const overhead = 3200 + sourceBytes + utf8Bytes(project?.directory ?? '');
  const wireBytes = Math.min(transport.wireBytes, Math.max(0, inputTokens * 3 - overhead));
  const promptBytes = Math.min(transport.promptBytes, Math.floor(wireBytes * 0.55));
  return { ...transport, wireBytes, promptBytes };
}

/* ------------------------------------------------------------ model history */

/** Turn groups: a lone turn, or an assistant turn plus its following tool results. */
function turnGroups(turns: Turn[]): Array<{ start: number; end: number }> {
  const groups: Array<{ start: number; end: number }> = [];
  for (let start = 0; start < turns.length; ) {
    let end = start + 1;
    if (turns[start].role === 'assistant') {
      while (turns[end]?.role === 'tool') end++;
    }
    groups.push({ start, end });
    start = end;
  }
  return groups;
}

export interface ModelHistoryWindow {
  turns: Turn[];
  checkpoint?: ContextCheckpoint;
  compacted: boolean;
}

export function modelHistory(
  turns: Turn[],
  options: { limits: HistoryLimits; previous?: ContextCheckpoint },
): ModelHistoryWindow {
  const { limits } = options;
  const previous = options.previous;
  if (
    turns.length <= limits.entries &&
    jsonBytes(turns) <= limits.wireBytes &&
    turns.every((turn) => utf8Bytes(turn.content) <= 64000)
  ) {
    return { turns, compacted: false };
  }

  let latestUser = turns.length - 1;
  while (latestUser >= 0 && turns[latestUser].role !== 'user') latestUser--;
  if (latestUser < 0) throw new Error('The task needs a user request before it can continue.');
  const current = turns[latestUser];

  // Keep a settled assistant tool batch and all its responses together.
  // Charge the prefix against both budgets before selecting recent groups.
  const groups = turnGroups(turns);
  let start = turns.length;
  const retained: Turn[][] = [];
  let entries = 3;
  const currentSize = jsonBytes(current);
  const anchorLimit = Math.min(1100, Math.floor(limits.wireBytes * 0.07));
  const checkpointLimit = Math.min(6000, Math.floor((limits.wireBytes - currentSize) * 0.18));
  // Reserve room for the two archival messages, accounting for JSON quoting.
  let bytes = currentSize + Math.max(240, 2 * (anchorLimit + checkpointLimit) + 240);
  for (let index = groups.length - 1; index >= 0; index--) {
    const group = groups[index];
    const currentBytes = latestUser >= group.start && latestUser < group.end ? jsonBytes(current) : 0;
    const available = limits.wireBytes - bytes + currentBytes;
    let recent = turns.slice(group.start, group.end);
    if (entries + recent.length > limits.entries) break;
    let groupBytes = jsonBytes(recent);
    if (groupBytes > available || recent.some((turn) => utf8Bytes(turn.content) > 64000)) {
      recent = recent.map((turn, offset) =>
        group.start + offset === latestUser ? current : compactTurn(turn),
      );
      groupBytes = jsonBytes(recent);
      if (groupBytes > available && available > 0) {
        const target = Math.floor(available / (2 * recent.length));
        recent = recent.map((turn, offset) =>
          group.start + offset === latestUser ? current : compactTurn(turn, target),
        );
        groupBytes = jsonBytes(recent);
      }
    }
    if (groupBytes > available) break;
    retained.push(recent);
    entries += recent.length;
    bytes += groupBytes - currentBytes;
    start = group.start;
  }

  if (start === turns.length) {
    throw new Error('The latest coding step is too large to continue. Try a smaller, focused request.');
  }
  const tail = retained.reverse().flat();
  if (start === 0) return { turns: tail, compacted: true };

  const checkpoint = checkpointFor(turns, start, previous);
  const first = turns.find((turn) => turn.role === 'user') ?? current;
  // The account API starts every transcript with a user message. Follow the
  // saved user request with an assistant checkpoint, keeping archival text
  // separate from both system instructions and new user input.
  const anchor = latestUser < start && first === current
    ? current
    : { role: 'user', content: clip(first.content, anchorLimit) };
  const archiveBudget = Math.max(30, checkpointLimit);
  const synthesis = archiveBudget >= 900 ? checkpoint.synthesis : undefined;
  const archive = synthesis
    ? [
        'Historical checkpoint. Verify current files and tool results before acting.',
        clip(synthesis.text, Math.floor(archiveBudget * 0.52)),
        clip(checkpoint.text, Math.floor(archiveBudget * 0.38)),
      ].join('\n\n')
    : clip(checkpoint.text, archiveBudget);
  const prefix: Turn[] = [anchor, { role: 'assistant', content: archive }];
  if (latestUser < start && first !== current) prefix.push(current);
  const result = [...prefix, ...tail];
  if (jsonBytes(result) > limits.wireBytes) {
    throw new Error('The current request and latest tool results exceed the available coding context.');
  }
  return { turns: result, checkpoint, compacted: true };
}
