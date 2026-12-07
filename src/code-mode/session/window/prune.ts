// §D3 phase 2 — Prune (session spec S5-2, C6-3): deterministic
// clipping under its own measurable budget, before checkpoint and
// synthesis. Clip order: tool outputs first (largest first), then
// tool arguments; user/system turns are never clipped. Every clip
// leaves the in-band marker carrying a workspace/journal locator.
// Spill-to-disk is F22 (C6-8) and deliberately not built here: until
// F22 the locator names the workspace/journal source that produced
// the bytes. Pruning returns new turn objects; sources stay intact.

import type { SessionTurn } from '../record/schema.ts';
import { TOOL_RESULT_CAP_BYTES, pruneBudgetBytes } from './limits.ts';
import { utf8Bytes } from './measure.ts';

function codePointBytes(char: string): number {
  const cp = char.codePointAt(0) ?? 0;
  if (cp < 0x80) return 1;
  if (cp < 0x800) return 2;
  if (cp < 0x10000) return 3;
  return 4;
}

function sliceBytes(text: string, startByte: number, lengthBytes: number): string {
  if (lengthBytes <= 0) return '';
  let byte = 0;
  let out = '';
  for (const char of text) {
    const width = codePointBytes(char);
    if (byte + width > startByte && byte < startByte + lengthBytes) {
      out += char;
    }
    byte += width;
    if (byte >= startByte + lengthBytes) break;
  }
  return out;
}

export interface ClipResult {
  text: string;
  omittedBytes: number;
  clipped: boolean;
}

/**
 * Head/tail retention to a hard byte cap with the §D3 marker:
 * `[truncated: <N> bytes omitted; source <locator>]`. Total result
 * (marker included) never exceeds `capBytes`.
 */
export function clipToCap(
  text: string,
  capBytes: number,
  locator: string,
): ClipResult {
  const total = utf8Bytes(text);
  if (total <= capBytes) return { text, omittedBytes: 0, clipped: false };
  let omitted = total;
  let result = text;
  for (let iteration = 0; iteration < 3; iteration += 1) {
    const marker = `[truncated: ${omitted} bytes omitted; source ${locator}]`;
    const available = Math.max(0, capBytes - utf8Bytes(marker) - 2);
    const headBytes = Math.ceil(available / 2);
    const tailBytes = available - headBytes;
    const head = sliceBytes(text, 0, headBytes);
    const tail = sliceBytes(text, total - tailBytes, tailBytes);
    result = `${head}\n${marker}\n${tail}`;
    const nextOmitted = total - utf8Bytes(head) - utf8Bytes(tail);
    if (nextOmitted === omitted) break;
    omitted = nextOmitted;
  }
  const excess = utf8Bytes(result) - capBytes;
  if (excess > 0) {
    const marker = `[truncated: ${omitted} bytes omitted; source ${locator}]`;
    const headPart = result.slice(0, result.indexOf(marker));
    const tailPart = result.slice(result.indexOf(marker) + marker.length);
    const trimmedTail = sliceBytes(
      tailPart.replace(/^\n/, ''),
      0,
      Math.max(0, utf8Bytes(tailPart.replace(/^\n/, '')) - excess),
    );
    result = `${headPart}${marker}\n${trimmedTail}`;
  }
  return { text: result, omittedBytes: omitted, clipped: true };
}

function defaultLocator(turn: SessionTurn): string {
  const trace = turn.trace as Record<string, unknown> | undefined;
  const fromTrace = trace?.locator ?? trace?.source;
  if (typeof fromTrace === 'string' && fromTrace !== '') return fromTrace;
  const derived = turn.attachments?.find((a) => a.derivedText !== undefined);
  if (derived?.derivedText !== undefined) return derived.derivedText.filename;
  return 'unknown';
}

export interface PruneOptions {
  wireBudgetBytes: number;
  /** Wire bytes of the unpruned window (budgetStatus output). */
  currentWireBytes: number;
  locatorFor?: (turn: SessionTurn, index: number) => string;
}

export interface PruneResult {
  turns: SessionTurn[];
  savingsBytes: number;
  targetSavingsBytes: number;
  prunedTurnIndexes: number[];
}

interface Candidate {
  index: number;
  bytes: number;
}

export function pruneTurns(
  turns: readonly SessionTurn[],
  opts: PruneOptions,
): PruneResult {
  const copies = turns.map((turn) => ({ ...turn }));
  const locatorFor =
    opts.locatorFor ??
    ((turn: SessionTurn) => defaultLocator(turn));
  const shortfall = Math.max(0, opts.currentWireBytes - opts.wireBudgetBytes);
  const target = pruneBudgetBytes(opts.wireBudgetBytes, shortfall);
  let savings = 0;
  const pruned = new Set<number>();

  // Phase A1 (hard cap): every tool result over 16 KiB, largest first.
  const toolCandidates: Candidate[] = copies
    .map((turn, index) => ({ index, turn }))
    .filter(({ turn }) => turn.role === 'tool')
    .map(({ index, turn }) => ({ index, bytes: utf8Bytes(turn.content) }))
    .sort((a, b) => b.bytes - a.bytes);
  for (const candidate of toolCandidates) {
    const turn = copies[candidate.index];
    if (candidate.bytes <= TOOL_RESULT_CAP_BYTES) continue;
    const clip = clipToCap(
      turn.content,
      TOOL_RESULT_CAP_BYTES,
      locatorFor(turn, candidate.index),
    );
    if (clip.clipped) {
      savings += candidate.bytes - utf8Bytes(clip.text);
      copies[candidate.index] = { ...turn, content: clip.text };
      pruned.add(candidate.index);
    }
  }

  // Phase A2 (budgeted): further clip largest tool outputs until the
  // prune budget (25%-vs-shortfall) of savings is reached.
  if (savings < target) {
    const rest = toolCandidates
      .map((c) => ({ index: c.index, bytes: utf8Bytes(copies[c.index].content) }))
      .filter((c) => c.bytes > 1_024)
      .sort((a, b) => b.bytes - a.bytes);
    for (const candidate of rest) {
      if (savings >= target) break;
      const turn = copies[candidate.index];
      const clip = clipToCap(
        turn.content,
        Math.ceil(candidate.bytes / 2),
        locatorFor(turn, candidate.index),
      );
      if (clip.clipped) {
        savings += candidate.bytes - utf8Bytes(clip.text);
        copies[candidate.index] = { ...turn, content: clip.text };
        pruned.add(candidate.index);
      }
    }
  }

  // Phase B: tool arguments, largest first, within the same budget.
  if (savings < target) {
    const argCandidates: (Candidate & { callIndex: number })[] = [];
    copies.forEach((turn, index) => {
      (turn.calls ?? []).forEach((call, callIndex) => {
        argCandidates.push({
          index,
          callIndex,
          bytes: utf8Bytes(call.arguments),
        });
      });
    });
    argCandidates.sort((a, b) => b.bytes - a.bytes);
    for (const candidate of argCandidates) {
      if (savings >= target) break;
      const turn = copies[candidate.index];
      const call = turn.calls?.[candidate.callIndex];
      if (call === undefined || candidate.bytes <= 1_024) continue;
      const clip = clipToCap(
        call.arguments,
        Math.ceil(candidate.bytes / 2),
        `tool-argument:${call.id}`,
      );
      if (!clip.clipped) continue;
      const calls = [...(turn.calls ?? [])];
      calls[candidate.callIndex] = { ...call, arguments: clip.text };
      savings += candidate.bytes - utf8Bytes(clip.text);
      copies[candidate.index] = { ...turn, calls };
      pruned.add(candidate.index);
    }
  }

  return {
    turns: copies,
    savingsBytes: savings,
    targetSavingsBytes: target,
    prunedTurnIndexes: [...pruned].sort((a, b) => a - b),
  };
}
