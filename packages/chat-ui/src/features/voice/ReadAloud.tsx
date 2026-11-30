import { useSyncExternalStore } from 'react';
import { LoaderCircle, Pause, Volume2 } from 'lucide-react';
import { playback, readResponse } from './playback';

export default function ReadAloud({ id, text }: { id: string; text: string }) {
  const state = useSyncExternalStore(
    playback.subscribe,
    playback.snapshot,
    playback.serverSnapshot,
  );
  const active = state.id === id;
  return (
    <button
      className="icon-button"
      title="Read aloud"
      aria-label={active && state.status === 'playing' ? 'Pause reading' : 'Read aloud'}
      onClick={() => void readResponse(id, text)}
    >
      {active && state.status === 'loading' ? (
        <LoaderCircle className="spin" size={15} />
      ) : active && state.status === 'playing' ? (
        <Pause size={15} />
      ) : (
        <Volume2 size={15} />
      )}
    </button>
  );
}
