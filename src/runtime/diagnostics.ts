// E3 bounded redacted diagnostics ring (512 entries / 256 KiB,
// evict-oldest, in-memory only -- deliberately unlike transcripts).
// Records never carry bodies, prompts, headers, cookies or secret
// URLs; every stored string is sanitized. `logicalId` is minted once
// per logical request and survives retries; `attemptId` is fresh per
// attempt. request.ts records exactly once per attempt (the ring
// dedupes by logicalId+attemptId as a second layer), and app-root
// code subscribes via subscribeDiagnostics. No network egress of any
// kind originates in this module (E6 rejection).

import type { ErrorCode, Phase } from './events.ts';

export const MAX_ENTRIES = 512;
export const MAX_BYTES = 256 * 1024;

export type DiagnosticsOutcome = 'recovered' | 'terminal';

export interface DiagnosticsRecord {
  logicalId: string;
  attemptId: string;
  ts: number;
  path: string;
  code: ErrorCode;
  status?: number;
  /** 1-based attempt number within the logical request. */
  attempt: number;
  phase: Phase;
  willRetry: boolean;
  outcome?: DiagnosticsOutcome;
  delayMs?: number;
}

export type DiagnosticsInput = Omit<DiagnosticsRecord, 'ts' | 'path'> & {
  path: string;
  ts?: number;
};

const encoder = new TextEncoder();

function byteLength(text: string): number {
  return encoder.encode(text).length;
}

/**
 * Strip query/fragment (may carry secrets/session ids), CR/LF, other
 * control characters and log delimiters from a stored path.
 */
function sanitizePath(path: string): string {
  const withoutQuery = path.split(/[?#]/, 1)[0] ?? '';
  const cleaned = withoutQuery.replace(/[\u0000-\u001f\u007f|]/g, '');
  return cleaned.slice(0, 1024);
}

function sanitizeId(id: string): string {
  return id.replace(/[\u0000-\u001f\u007f|]/g, '').slice(0, 128);
}

function sanitizeNumber(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : undefined;
}

export type DiagnosticsListener = (record: DiagnosticsRecord) => void;

export class DiagnosticsRing {
  private records: DiagnosticsRecord[] = [];
  private sizes: number[] = [];
  private keys = new Set<string>();
  private bytes = 0;
  private listeners = new Set<DiagnosticsListener>();
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  get entryCount(): number {
    return this.records.length;
  }

  get totalBytes(): number {
    return this.bytes;
  }

  /**
   * Store one record. Returns true when a new entry was added.
   * A second record for the same logicalId+attemptId is deduped
   * (single-notify per attempt), except that a later outcome
   * (recovered/terminal) merges onto the existing entry. A throwing
   * subscriber never breaks or delays the caller: each listener runs
   * in its own containment boundary.
   */
  record(input: DiagnosticsInput): boolean {
    const record: DiagnosticsRecord = {
      logicalId: sanitizeId(input.logicalId),
      attemptId: sanitizeId(input.attemptId),
      ts: input.ts ?? this.now(),
      path: sanitizePath(input.path),
      code: input.code,
      status: sanitizeNumber(input.status),
      attempt: sanitizeNumber(input.attempt) ?? 0,
      phase: input.phase,
      willRetry: input.willRetry,
      outcome: input.outcome,
      delayMs: sanitizeNumber(input.delayMs),
    };
    const key = `${record.logicalId}\u0000${record.attemptId}`;
    const size = byteLength(JSON.stringify(record));
    if (size > MAX_BYTES) return false;
    if (this.keys.has(key)) {
      const index = this.records.findIndex(
        (entry) => entry.logicalId === record.logicalId && entry.attemptId === record.attemptId,
      );
      const existing = index >= 0 ? this.records[index] : undefined;
      if (existing && input.outcome && !existing.outcome) {
        const updated = { ...existing, outcome: input.outcome };
        const updatedSize = byteLength(JSON.stringify(updated));
        this.bytes += updatedSize - this.sizes[index];
        this.records[index] = updated;
        this.sizes[index] = updatedSize;
        this.notify(updated);
      }
      return false;
    }
    this.records.push(record);
    this.sizes.push(size);
    this.keys.add(key);
    this.bytes += size;
    while (this.records.length > MAX_ENTRIES || this.bytes > MAX_BYTES) {
      const evicted = this.records.shift();
      const evictedSize = this.sizes.shift() ?? 0;
      this.bytes -= evictedSize;
      if (evicted) this.keys.delete(`${evicted.logicalId}\u0000${evicted.attemptId}`);
    }
    this.notify(record);
    return true;
  }

  snapshot(): DiagnosticsRecord[] {
    return this.records.map((record) => ({ ...record }));
  }

  /** All records for one logical request, oldest first (E4 join). */
  recordsForLogicalId(logicalId: string): DiagnosticsRecord[] {
    const clean = sanitizeId(logicalId);
    return this.records
      .filter((record) => record.logicalId === clean)
      .map((record) => ({ ...record }));
  }

  subscribe(listener: DiagnosticsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  clear(): void {
    this.records = [];
    this.sizes = [];
    this.keys.clear();
    this.bytes = 0;
  }

  private notify(record: DiagnosticsRecord): void {
    for (const listener of this.listeners) {
      try {
        listener({ ...record });
      } catch {
        // Containment: a throwing sink withholds its view of this
        // record and must never break the request path.
      }
    }
  }
}

export function createDiagnosticsRing(now?: () => number): DiagnosticsRing {
  return new DiagnosticsRing(now);
}

/** Shared default ring (a fresh instance = restart: fresh counter). */
export const diagnosticsRing = new DiagnosticsRing();

/** Contained entry point used by request.ts; never throws. */
export function recordTransportFailure(input: DiagnosticsInput): boolean {
  try {
    return diagnosticsRing.record(input);
  } catch {
    return false;
  }
}

/** Record a success that followed failures of the same logical request. */
export function recordTransportRecovery(
  input: Omit<DiagnosticsInput, 'outcome' | 'willRetry'>,
): boolean {
  return recordTransportFailure({ ...input, willRetry: false, outcome: 'recovered' });
}

export function subscribeDiagnostics(listener: DiagnosticsListener): () => void {
  return diagnosticsRing.subscribe(listener);
}

export function getDiagnosticsSnapshot(): DiagnosticsRecord[] {
  return diagnosticsRing.snapshot();
}

export function getDiagnosticsForLogicalId(logicalId: string): DiagnosticsRecord[] {
  return diagnosticsRing.recordsForLogicalId(logicalId);
}

/** Final outcome across one logical request's records, if settled. */
export function logicalOutcome(records: readonly DiagnosticsRecord[]): DiagnosticsOutcome | undefined {
  let outcome: DiagnosticsOutcome | undefined;
  for (const record of records) {
    if (record.outcome) outcome = record.outcome;
  }
  return outcome;
}

function hashId(id: string): string {
  let hash = 5381;
  for (let index = 0; index < id.length; index += 1) {
    hash = ((hash << 5) + hash + id.charCodeAt(index)) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * E19 pure serializer (user-clicked local export lands in Folder 14b;
 * this is its data half). Ids are hashed, never the raw in-memory
 * values, and the output respects the ring caps: at most 512 records
 * and 256 KiB serialized.
 */
export function serializeRingForExport(records: readonly DiagnosticsRecord[]): string {
  const recent = records.slice(-MAX_ENTRIES).map((record) => ({
    ...record,
    logicalId: hashId(record.logicalId),
    attemptId: hashId(record.attemptId),
  }));
  let serialized = JSON.stringify({ version: 1, records: recent });
  while (recent.length > 0 && byteLength(serialized) > MAX_BYTES) {
    recent.shift();
    serialized = JSON.stringify({ version: 1, records: recent });
  }
  return serialized;
}

// --- Legacy surface (kept compatible; request.ts no longer double-
// notifies through it). The CustomEvent carries only the formatted
// message, exactly as before. ---

const EVENT = 'redchats:transport-error';

export function notifyTransportError(message: string): void {
  console.error('[Redchats transport]', message);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: message }));
  }
}

export function subscribeTransportErrors(listener: (message: string) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<string>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
