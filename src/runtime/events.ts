// Mirrors src-tauri/src/api/events.rs::ApiEvent.
export type ApiEvent =
  | { type: 'status'; status: number; statusText: string; headers: [string, string][] }
  | { type: 'chunk'; data: string }
  | { type: 'end' }
  | { type: 'error'; message: string };

export interface Status {
  status: number;
  statusText: string;
  headers: [string, string][];
}

export function abortError(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('Request cancelled', 'AbortError');
}
