// M-20 audio/video transcript UI halves (F22-T3): speech-seam-driven
// states only. Audio transcript enters the draft ONLY through the
// explicit Insert-transcript button (parent applies
// `insertTranscriptAtCaret`); video is transcript-first with frames
// solely for user-cited intervals. Pipelines are B-CAT blocked — when
// no speech provider is advertised this renders the named
// unavailable-by-platform state and nothing is faked.
import {
  audioStateLabel,
  citedFramesLabel,
  planTranscriptInsert,
  videoPlanLabel,
  type AudioIntakeState,
  type CitedInterval,
  type SpeechState,
} from './MediaIntake.ts';
import './multimodal.css';

export interface TranscriptPanelProps {
  /** RP-U22 speech advertisement verdict (MediaIntake.deriveSpeechState). */
  speech: SpeechState;
  /** Audio lifecycle; absent = no audio attached. */
  audioState?: AudioIntakeState;
  /** Transcript text when `ready-to-insert`; never auto-applied. */
  transcript?: string;
  /** Explicit Insert-transcript action (parent splices at the caret). */
  onInsertTranscript?(transcript: string): void;
  /** Video duration in seconds; absent = no video attached. */
  videoDurationSec?: number;
  /** Approximate whole-video token cost at 1 FPS, when estimable. */
  approxVideoTokensAt1Fps?: number;
  /** User-cited intervals — the only ranges frames may come from. */
  citedIntervals?: readonly CitedInterval[];
}

export function isInsertEnabled(props: TranscriptPanelProps): boolean {
  return (
    planTranscriptInsert(
      props.audioState ?? 'unavailable-by-platform',
      props.transcript,
    ).kind === 'insert-transcript'
  );
}

export function TranscriptPanel(props: TranscriptPanelProps) {
  const hasAudio = props.audioState !== undefined;
  const hasVideo = props.videoDurationSec !== undefined;
  if (!hasAudio && !hasVideo && props.speech.state === 'available') return null;
  const insertPlan = planTranscriptInsert(
    props.audioState ?? 'unavailable-by-platform',
    props.transcript,
  );
  return (
    <div className="cm-multi-transcript" aria-label="Audio and video transcript">
      {props.speech.state === 'unavailable-by-platform' ? (
        <p className="cm-multi-gate-note" role="status">
          {props.speech.reason ??
            'Speech-to-text is unavailable on this device (unavailable-by-platform).'}
        </p>
      ) : null}
      {hasAudio ? (
        <div className="cm-multi-derived">
          <p className="cm-multi-chip-state">{audioStateLabel(props.audioState as AudioIntakeState)}</p>
          {props.audioState === 'ready-to-insert' && props.transcript !== undefined ? (
            <>
              <p className="cm-multi-derived-text">{props.transcript}</p>
              <button
                type="button"
                className="cm-multi-mini"
                disabled={insertPlan.kind !== 'insert-transcript' || props.onInsertTranscript === undefined}
                title={insertPlan.kind === 'refused'
                  ? insertPlan.reason
                  : props.onInsertTranscript === undefined
                    ? 'Insert is wired by the composer (caret seam).'
                    : 'Append the transcript at the caret; existing draft text is otherwise untouched.'}
                onClick={() => {
                  if (insertPlan.kind === 'insert-transcript') {
                    props.onInsertTranscript?.(insertPlan.transcript);
                  }
                }}
              >
                Insert transcript
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      {hasVideo ? (
        <div className="cm-multi-derived">
          <p className="cm-multi-chip-state">
            {videoPlanLabel(props.videoDurationSec as number, props.approxVideoTokensAt1Fps)}
          </p>
          <p className="cm-multi-chip-state">
            {citedFramesLabel(props.citedIntervals ?? [])}
          </p>
        </div>
      ) : null}
    </div>
  );
}
