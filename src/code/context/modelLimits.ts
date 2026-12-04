import type { ProjectContext } from '../types';
import { utf8Bytes } from './textLimits';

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
