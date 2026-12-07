// Actuation tool-result handling (STR-7; PLAN F20): browser and
// agent-PTY ticket results enter the transcript through the same
// bounded normalisation as every tool result (§D3 caps via
// `boundLiveOutput`). Screenshot evidence follows I2-6: CSS-scale
// refs labelled `Image N:`, deduped by prepared reference,
// per-turn caps 4 images / 8 MiB, excess labelled — never dropped
// silently. Agent-PTY output keeps retained≠consumed paging and
// its readiness reason (`timeout|inferred_idle`, never claimed
// as exit). This file is the session half of both browserTools
// and agentTerminal duties (single-file STR-7 seam; the split
// into two loop files is a coordinator call, not a behaviour).

import {
  AGENT_PTY_TOOL_NAMES,
  BROWSER_TOOL_NAME,
  MAX_PER_TASK_SCREENSHOTS,
  SCREENSHOT_REDACTION_NOTE,
  screenshotCapViolations,
  type PageWindow,
  type ScreenshotRef,
} from '../../../bridge/shapes/actuation.ts';
import type { ToolResult } from '../../../bridge/shapes/run.ts';
import type { SessionTurnAttachment } from '../../record/schema.ts';
import { boundLiveOutput } from './toolCalls.ts';

/** Per-turn tool-image caps (I2-6 defaults). */
export const TURN_IMAGE_CAP = 4;
export const TURN_IMAGE_BYTES_CAP = 8 * 1024 * 1024;

export function isActuationToolName(name: string): boolean {
  return (
    name === BROWSER_TOOL_NAME ||
    (AGENT_PTY_TOOL_NAMES as readonly string[]).includes(name)
  );
}

export interface ActuationOutcome {
  content: string;
  failed: boolean;
  trace: Record<string, unknown>;
  attachments?: SessionTurnAttachment[];
  /** Kept screenshot evidence refs (post cap/dedupe), for audit. */
  evidence?: ScreenshotRef[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function stringField(rec: Record<string, unknown>, key: string): string | undefined {
  const v = rec[key];
  return typeof v === 'string' ? v : undefined;
}

function numberField(rec: Record<string, unknown>, key: string): number | undefined {
  const v = rec[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

/** Coerce one unknown value to a ScreenshotRef, or null (never invented). */
export function asScreenshotRef(value: unknown): ScreenshotRef | null {
  const rec = asRecord(value);
  if (rec === null) return null;
  const path = stringField(rec, 'path');
  const width = numberField(rec, 'width');
  const height = numberField(rec, 'height');
  const sizeBytes = numberField(rec, 'sizeBytes');
  const taskId = stringField(rec, 'taskId');
  if (path === undefined || width === undefined || height === undefined || sizeBytes === undefined || taskId === undefined) {
    return null;
  }
  const cost = rec['costClass'];
  const costClass =
    cost === 'included' || cost === 'metered' || cost === 'unknown' ? cost : 'unknown';
  const uploadId = stringField(rec, 'uploadId');
  return {
    path,
    width,
    height,
    sizeBytes,
    taskId,
    costClass,
    ...(uploadId !== undefined ? { uploadId } : {}),
  };
}

/**
 * Apply I2-6 per-turn caps + prepared-reference dedupe to refs.
 * Returns kept refs (in order), the omitted count with reasons
 * (labelled by the caller, never silent), and cap violations.
 */
export function capEvidenceRefs(refs: readonly ScreenshotRef[]): {
  kept: ScreenshotRef[];
  omitted: number;
  violations: string[];
} {
  const seen = new Set<string>();
  const kept: ScreenshotRef[] = [];
  const violations: string[] = [];
  let bytes = 0;
  let omitted = 0;
  for (const ref of refs) {
    const bad = screenshotCapViolations(ref);
    if (bad.length > 0) {
      violations.push(`${ref.path}: ${bad.join(', ')}`);
      omitted += 1;
      continue;
    }
    if (seen.has(ref.path)) {
      omitted += 1; // dedupe by prepared reference (I2-6)
      continue;
    }
    if (kept.length >= TURN_IMAGE_CAP || bytes + ref.sizeBytes > TURN_IMAGE_BYTES_CAP) {
      omitted += 1;
      continue;
    }
    seen.add(ref.path);
    bytes += ref.sizeBytes;
    kept.push(ref);
  }
  // Per-task cap is host-enforced at capture; re-state it here so a
  // hand-built result cannot smuggle a 21st ref past the session.
  if (kept.length > MAX_PER_TASK_SCREENSHOTS) {
    omitted += kept.length - MAX_PER_TASK_SCREENSHOTS;
    kept.length = MAX_PER_TASK_SCREENSHOTS;
  }
  return { kept, omitted, violations };
}

/**
 * Normalise one ticket result for an actuation tool. Non-actuation
 * outputs fall through to the shared bounded serialisation, so
 * this stays a safe drop-in at the tool-result seam.
 */
export function normaliseActuationResult(
  result: ToolResult,
  opts: { visionCapable?: boolean } = {},
): ActuationOutcome {
  if (!result.ok) {
    const text = typeof result.error === 'string' ? result.error : 'Actuation tool failed.';
    const b = boundLiveOutput(text);
    return { content: b.text, failed: true, trace: { state: 'failed' } };
  }
  const output = asRecord(result.output);
  if (output === null) {
    if (typeof result.output === 'string') {
      return { content: boundLiveOutput(result.output).text, failed: false, trace: { state: 'completed' } };
    }
    return { content: boundLiveOutput('').text, failed: false, trace: { state: 'completed' } };
  }

  // Browser result: screenshot evidence refs (I2-6) + text facts.
  const rawRefs = Array.isArray(output['screenshotRefs']) ? (output['screenshotRefs'] as unknown[]) : [];
  const refs = rawRefs.flatMap((r) => {
    const ref = asScreenshotRef(r);
    return ref === null ? [] : [ref];
  });
  const textParts: string[] = [];
  const text = stringField(output, 'text');
  if (text !== undefined) textParts.push(text);
  const errorText = stringField(output, 'error');
  if (errorText !== undefined) textParts.push(errorText);

  let evidence: ScreenshotRef[] | undefined;
  let attachments: SessionTurnAttachment[] | undefined;
  if (refs.length > 0) {
    const capped = capEvidenceRefs(refs);
    evidence = capped.kept;
    capped.kept.forEach((ref, i) => {
      textParts.push(
        `Image ${i + 1}: ${ref.path} (${ref.width}x${ref.height}, ${ref.sizeBytes} bytes; ${SCREENSHOT_REDACTION_NOTE})`,
      );
    });
    for (const v of capped.violations) textParts.push(`[screenshot evidence refused: ${v}]`);
    if (capped.omitted > 0) {
      textParts.push(
        `[${capped.omitted} screenshot evidence ref(s) omitted: per-turn cap ${TURN_IMAGE_CAP} images/${TURN_IMAGE_BYTES_CAP} bytes or duplicate reference]`,
      );
    }
    if (opts.visionCapable === true) {
      const atts = capped.kept.flatMap((ref) =>
        ref.uploadId !== undefined
          ? [{ uploadId: ref.uploadId, mime: 'image/png', width: ref.width, height: ref.height }]
          : [],
      );
      if (atts.length > 0) attachments = atts;
    } else if (capped.kept.length > 0) {
      textParts.push('[screenshot evidence kept as labelled refs; this route is not vision-capable]');
    }
  }

  // Agent-PTY result: retained≠consumed paging + readiness reason.
  // Exit is stated ONLY from the host's explicit `exited` fact.
  const pageRec = asRecord(output['page']);
  if (pageRec !== null) {
    const page = pageRec as unknown as PageWindow;
    if (typeof page.text === 'string') textParts.push(page.text);
  }
  // (Agent-PTY plain `text` was already pushed above; no duplicate.)
  const infoRec = asRecord(output['session']) ?? asRecord(output['info']);
  const readiness =
    stringField(output, 'readiness') ??
    (infoRec !== null ? stringField(infoRec, 'readiness') : undefined);
  if (readiness === 'timeout' || readiness === 'inferred_idle') {
    textParts.push(`[agent PTY readiness: ${readiness} (not an exit)]`);
  }
  const exited = output['exited'] === true || (infoRec !== null && infoRec['exited'] === true);
  if (exited) {
    const code = numberField(output, 'exitCode');
    textParts.push(`[agent PTY exited${code !== undefined ? ` with code ${code}` : ''}]`);
  }

  const joined = boundLiveOutput(textParts.join('\n'));
  return {
    content: joined.text,
    failed: false,
    trace: { state: 'completed' },
    ...(attachments !== undefined ? { attachments } : {}),
    ...(evidence !== undefined ? { evidence } : {}),
  };
}

