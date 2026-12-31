import { useSyncExternalStore } from 'react';
import { LoaderCircle, Pause, Play, RotateCcw, X } from 'lucide-react';
import {
  playback,
  pausePlayback,
  resumePlayback,
  seekPlayback,
  setPlaybackRate,
  stopPlayback,
} from './playback';
const time = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60)
    .toString()
    .padStart(2, '0')}`;
export default function SpeechPlayer() {
  const state = useSyncExternalStore(
    playback.subscribe,
    playback.snapshot,
    playback.serverSnapshot,
  );
  if (!state.id) return null;
  return (
    <section className="speech-player" aria-label="Read aloud player">
      <div className="speech-player-heading">
        <span>{state.device ? 'Device voice' : 'Read aloud'}{!state.device && state.parts > 1 ? ` · Part ${state.part} of ${state.parts}` : ''}</span>
        <button className="icon-button" onClick={stopPlayback} aria-label="Close read aloud">
          <X size={17} />
        </button>
      </div>
      <div className="speech-player-controls">
        <button
          className="icon-button"
          disabled={state.status === 'loading'}
          aria-label={state.status === 'playing' ? 'Pause reading' : 'Resume reading'}
          onClick={() => (state.status === 'playing' ? pausePlayback() : void resumePlayback())}
        >
          {state.status === 'loading' ? (
            <LoaderCircle className="spin" size={18} />
          ) : state.status === 'playing' ? (
            <Pause size={18} />
          ) : (
            <Play size={18} />
          )}
        </button>
        <button
          className="icon-button"
          aria-label={state.device ? 'Previous phrase' : 'Rewind 15 seconds'}
          disabled={!state.duration}
          onClick={() => seekPlayback(state.position - (state.device ? 1 : 15))}
        >
          <RotateCcw size={16} />
        </button>
        <input
          type="range"
          aria-label="Reading progress in current audio part"
          min={0}
          max={state.duration || 1}
          step={state.device ? 1 : 0.1}
          value={Math.min(state.position, state.duration || 1)}
          disabled={!state.duration}
          onChange={(event) => seekPlayback(Number(event.target.value))}
        />
        <span className="speech-time">
          {state.device ? state.part + ' / ' + state.parts : time(state.position) + ' / ' + time(state.duration)}
        </span>
        <select
          aria-label="Reading speed"
          value={state.rate}
          onChange={(event) => setPlaybackRate(Number(event.target.value))}
        >
          {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
            <option key={rate} value={rate}>
              {rate}×
            </option>
          ))}
        </select>
      </div>
      {state.error && <p role="status">{state.error}</p>}
    </section>
  );
}
