// Voice-dictation + external-editor pure model (C-32; producers
// rust RP-U22 speech seam (IPC-only) + RP-U23 external-editor seam
// `code_open_external_editor`, bridge B-U5 leg B `hostSeams.ts`).
// NEITHER bridge port exists in this build (verified: no
// `ports/hostSeams.ts`, no speech/editor host files), so the
// external-editor control keeps its named unavailable state and
// dictation falls back to the feature-detected browser
// SpeechRecognition seam below (absent API = unavailable state
// stands) — never a paid service, never fake transcription. Recognised
// speech arrives ONLY through the seam's onTranscript callback and
// appends as ordinary editable text at the caret; the editor
// round-trip replaces the buffer through the same path, with an
// empty editor file = no change + named notice.

export interface SpeechSeam {
  /** Explicit capability fact; false/absent seam = unavailable. */
  available?: boolean;
  start(): Promise<void>;
  stop(): Promise<void>;
  setMuted?(muted: boolean): void;
  onTranscript?(cb: (text: string) => void): (() => void) | void;
}

export interface EditorSeam {
  /** RP-U23 round-trip: write temp .md, open $EDITOR host-side,
   * read back. Resolves with the edited file text ('' = empty). */
  openExternalEditor(text: string): Promise<string>;
}

export type DictationState =
  | 'unavailable' | 'connecting' | 'active' | 'muted' | 'idle' | 'error';

export type DictationEvent =
  | { type: 'start' }
  | { type: 'started' }
  | { type: 'start-failed'; message: string }
  | { type: 'toggle-mute' }
  | { type: 'stop' };

export const SPEECH_UNAVAILABLE_REASON =
  'Dictation isn’t available here — no speech-recognition seam (RP-U22) is wired in this build.';
export const EDITOR_UNAVAILABLE_REASON =
  'External editor isn’t available here — the editor seam (RP-U23) is not wired in this build.';

export function initialDictationState(speech: SpeechSeam | null | undefined): DictationState {
  return speech == null || speech.available === false ? 'unavailable' : 'idle';
}

export function reduceDictation(
  state: DictationState, event: DictationEvent,
): { state: DictationState; notice: string } {
  switch (event.type) {
    case 'start':
      return state === 'idle' || state === 'error'
        ? { state: 'connecting', notice: '' }
        : { state, notice: '' };
    case 'started':
      return state === 'connecting' ? { state: 'active', notice: '' } : { state, notice: '' };
    case 'start-failed':
      return { state: 'error', notice: `Dictation couldn’t start: ${event.message}` };
    case 'toggle-mute':
      if (state === 'active') return { state: 'muted', notice: '' };
      if (state === 'muted') return { state: 'active', notice: '' };
      return { state, notice: '' };
    case 'stop':
      return state === 'active' || state === 'muted' || state === 'connecting'
        ? { state: 'idle', notice: '' } : { state, notice: '' };
  }
}

/** Visible strip label per state (mute/stop are controls, not keys). */
export function dictationStateLabel(state: DictationState): string {
  switch (state) {
    case 'unavailable': return SPEECH_UNAVAILABLE_REASON;
    case 'connecting': return 'Connecting…';
    case 'active': return 'Listening — speak, then stop or mute.';
    case 'muted': return 'Muted — dictation is paused, nothing is captured.';
    case 'idle': return 'Dictation off.';
    case 'error': return 'Dictation unavailable.';
  }
}

/** External-editor round-trip result (C-32 empty-file rule). */
export function applyEditorRoundTrip(
  current: string, edited: string,
): { text: string; changed: boolean; notice: string | null } {
  if (edited === '') {
    return {
      text: current, changed: false,
      notice: 'External editor returned an empty file — your draft is unchanged.',
    };
  }
  if (edited === current) {
    return { text: current, changed: false, notice: 'External editor made no changes.' };
  }
  return { text: edited, changed: true, notice: null };
}

// --- Browser SpeechRecognition attempt (feature-detected) ----------
// Real listen session when the webview exposes the API: final
// results only (interims would duplicate at the caret), each final
// transcript delivered to the seam's listener via onTranscript so
// the strip appends it through the normal caret edit path. Mute
// stops the recogniser (nothing captured while muted); unmute
// starts a fresh one. Absent API = null ctor, strip stays in its
// named unavailable state — never a fake transcription.

export interface RecognitionAlternativeLike { transcript: string }
export interface RecognitionResultLike {
  isFinal: boolean;
  [index: number]: RecognitionAlternativeLike | undefined;
  length: number;
}
export interface RecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<RecognitionResultLike>;
}
export interface RecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang?: string;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort?(): void;
}
export type RecognitionCtor = new () => RecognitionLike;

/** `SpeechRecognition` or its `webkit` alias on a window-like. */
export function browserRecognitionCtor(
  win: { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown },
): RecognitionCtor | null {
  const ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  return typeof ctor === 'function' ? ctor as RecognitionCtor : null;
}

/** Final-result transcripts of one recognition event, in order. */
export function finalTranscriptsFromEvent(event: RecognitionEventLike): string[] {
  const out: string[] = [];
  for (let i = event.resultIndex; i < event.results.length; i += 1) {
    const result = event.results[i];
    if (result === undefined || result.isFinal !== true) continue;
    const text = result[0]?.transcript?.trim() ?? '';
    if (text !== '') out.push(text);
  }
  return out;
}

/** SpeechSeam backed by a real recogniser instance per listen. */
export function createBrowserSpeechSeam(ctor: RecognitionCtor): SpeechSeam {
  let rec: RecognitionLike | null = null;
  let muted = false;
  const listeners = new Set<(text: string) => void>();
  const emit = (text: string): void => { for (const cb of listeners) cb(text); };
  const launch = (): void => {
    const next = new ctor();
    next.continuous = true;
    next.interimResults = false;
    next.onresult = (event) => {
      if (muted) return;
      for (const text of finalTranscriptsFromEvent(event)) emit(text);
    };
    next.onerror = () => { if (rec === next) rec = null; };
    next.onend = () => { if (rec === next) rec = null; };
    rec = next;
    next.start();
  };
  return {
    available: true,
    start: async () => { if (rec === null && !muted) launch(); },
    stop: async () => {
      const current = rec;
      rec = null;
      try { current?.stop(); } catch { /* already stopped */ }
    },
    setMuted: (nextMuted) => {
      muted = nextMuted;
      if (muted) {
        const current = rec;
        rec = null;
        try { current?.stop(); } catch { /* already stopped */ }
      } else if (rec === null) {
        try { launch(); } catch { /* strip surfaces the failure state */ }
      }
    },
    onTranscript: (cb) => {
      listeners.add(cb);
      return () => { listeners.delete(cb); };
    },
  };
}

/** Insert dictated text at the caret as ordinary editable text. */
export function appendAtCaret(
  draft: string, caret: number, text: string,
): { text: string; caret: number } {
  if (text === '') return { text: draft, caret };
  const at = Math.max(0, Math.min(caret, draft.length));
  const before = draft.slice(0, at);
  const needsSpace = before !== '' && !/\s$/.test(before) && !/^\s/.test(text);
  const inserted = (needsSpace ? ' ' : '') + text;
  return {
    text: before + inserted + draft.slice(at),
    caret: at + inserted.length,
  };
}
