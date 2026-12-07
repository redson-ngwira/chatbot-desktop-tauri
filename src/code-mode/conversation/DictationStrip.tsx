// Voice-dictation strip + external-editor button (C-32).
// Connecting → Active with live/muted indicator without displacing
// the buffer; recognised speech appends as ordinary editable text
// at the caret through the caller's normal edit path; mute/stop
// are visible controls, never hidden keys. Seam resolution: an
// explicit speechSeam prop wins; otherwise the strip feature-
// detects window.SpeechRecognition/webkitSpeechRecognition and
// runs a real listen session through it (final transcripts only).
// With neither, the named no-capability state stands, and the
// external-editor control names its RP-U23 state (no
// code_open_external_editor port exists on disk) — never a paid
// service, never fake transcription. Empty editor file = no change
// plus the named notice (DictationStripModel.applyEditorRoundTrip).

import { useEffect, useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import {
  applyEditorRoundTrip, browserRecognitionCtor, createBrowserSpeechSeam,
  dictationStateLabel, initialDictationState,
  reduceDictation, EDITOR_UNAVAILABLE_REASON,
  type DictationState, type EditorSeam, type SpeechSeam,
} from './DictationStripModel.ts';

export interface DictationStripProps {
  /** Current buffer (external-editor round-trip source). */
  text: string;
  /** RP-U22 speech seam; null/undefined = named unavailable state. */
  speechSeam?: SpeechSeam | null;
  /** RP-U23 external-editor seam; null/undefined = named unavailable. */
  editorSeam?: EditorSeam | null;
  /** Append recognised speech at the caret (ComposeBox edit path). */
  onAppendText?(text: string): void;
  /** Replace the buffer with the editor round-trip result. */
  onReplaceText?(text: string): void;
}

export function DictationStrip(props: DictationStripProps) {
  // Feature-detected browser seam (created lazily, once): a real
  // recogniser only exists after Start; absent API stays null and
  // the named unavailable state below stands.
  const browserSeamRef = useRef<SpeechSeam | null | undefined>(undefined);
  if (browserSeamRef.current === undefined) {
    const ctor = typeof window === 'undefined' ? null
      : browserRecognitionCtor(window as unknown as {
          SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown;
        });
    browserSeamRef.current = ctor !== null ? createBrowserSpeechSeam(ctor) : null;
  }
  const seam = props.speechSeam ?? browserSeamRef.current;
  const [state, setState] = useState<DictationState>(() => initialDictationState(seam));
  const [notice, setNotice] = useState('');
  const [editorBusy, setEditorBusy] = useState(false);
  const propsRef = useRef(props);
  propsRef.current = props;

  // Re-derive availability if the seam itself arrives/leaves.
  useEffect(() => {
    setState((s) => (s === 'unavailable' || initialDictationState(seam) === 'unavailable'
      ? initialDictationState(seam) : s));
  }, [seam]);

  const listening = state === 'active' || state === 'muted' || state === 'connecting';

  // Transcript subscription lives only while capturing.
  useEffect(() => {
    if (seam === null || (state !== 'active' && state !== 'muted')) return;
    if (typeof seam.onTranscript !== 'function') return;
    return seam.onTranscript((text) => {
      if (text !== '') propsRef.current.onAppendText?.(text);
    }) ?? undefined;
  }, [seam, state]);

  // Never leave a recogniser capturing after the strip unmounts.
  useEffect(() => () => { void seam?.stop().catch(() => undefined); }, [seam]);
  const start = async (): Promise<void> => {
    if (seam === null) return;
    setState((s) => reduceDictation(s, { type: 'start' }).state);
    try {
      await seam.start();
      setState((s) => reduceDictation(s, { type: 'started' }).state);
      setNotice('');
    } catch (error) {
      const r = reduceDictation('connecting', {
        type: 'start-failed',
        message: error instanceof Error ? error.message : 'capture refused',
      });
      setState(r.state);
      setNotice(r.notice);
    }
  };
  const stop = async (): Promise<void> => {
    setState((s) => reduceDictation(s, { type: 'stop' }).state);
    try { await seam?.stop(); } catch { /* already stopped */ }
  };
  const toggleMute = (): void => {
    setState((s) => {
      const next = reduceDictation(s, { type: 'toggle-mute' });
      seam?.setMuted?.(next.state === 'muted');
      return next.state;
    });
  };
  const openEditor = async (): Promise<void> => {
    const editor = propsRef.current.editorSeam ?? null;
    if (editor === null || editorBusy) return;
    setEditorBusy(true);
    try {
      const edited = await editor.openExternalEditor(propsRef.current.text);
      const round = applyEditorRoundTrip(propsRef.current.text, edited);
      if (round.changed) propsRef.current.onReplaceText?.(round.text);
      setNotice(round.notice ?? 'Editor changes applied to the draft.');
    } catch (error) {
      setNotice(`External editor failed: ${error instanceof Error ? error.message : 'could not open'} — your draft is unchanged.`);
    } finally { setEditorBusy(false); }
  };

  const speechReason = state === 'unavailable' ? dictationStateLabel(state) : null;
  // No seam and no browser recognition: collapse to a single muted mic
  // affordance instead of permanent unavailable paragraphs in the
  // composer (reason stays available as the button title).
  if (seam === null && props.editorSeam == null) {
    return (
      <button type="button" className="cm-conv-mini" disabled
        title="Dictation isn't available here"
        aria-label="Dictation isn't available here">
        <Mic size={14} aria-hidden="true" />
      </button>
    );
  }
  return (
    <div className="cm-conv-dictation" data-dictation-state={state}
      aria-label="Dictation">
      {state === 'unavailable' ? (
        <span className="cm-conv-note" role="status">{speechReason}</span>
      ) : state === 'error' ? (
        <span className="cm-conv-note" role="status">
          {notice !== '' ? notice : dictationStateLabel(state)}
        </span>
      ) : (
        <span className="cm-conv-note" role="status" aria-live="polite">
          {dictationStateLabel(state)}
        </span>
      )}
      {state === 'idle' || state === 'error' ? (
        <button type="button" className="cm-conv-mini" onClick={() => void start()}>
          Start dictation
        </button>
      ) : null}
      {listening ? (
        <>
          <span aria-hidden="true">{state === 'muted' ? 'Muted' : '● Listening'}</span>
          <button type="button" className="cm-conv-mini" onClick={toggleMute}>
            {state === 'muted' ? 'Unmute' : 'Mute'}
          </button>
          <button type="button" className="cm-conv-mini" onClick={() => void stop()}>
            Stop
          </button>
        </>
      ) : null}
      {props.editorSeam != null ? (
        <button type="button" className="cm-conv-mini" disabled={editorBusy}
          onClick={() => void openEditor()}>
          {editorBusy ? 'Opening editor…' : 'Edit in external editor'}
        </button>
      ) : (
        <span className="cm-conv-note" role="status">{EDITOR_UNAVAILABLE_REASON}</span>
      )}
      {notice !== '' && state !== 'error' ? (
        <span className="cm-conv-note" role="status">{notice}</span>
      ) : null}
    </div>
  );
}
