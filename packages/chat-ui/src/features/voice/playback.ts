import { deviceSpeech, phrases, utterance } from './device';
import { closeActiveVoice } from './session';
import { speechURL, spokenText } from '../../shared/lib/media';

export type PlaybackState = {
  device?: boolean;
  id: string;
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'ended';
  position: number;
  duration: number;
  rate: number;
  part: number;
  parts: number;
  error: string;
};
const empty: PlaybackState = {
  id: '',
  status: 'idle',
  position: 0,
  duration: 0,
  rate: 1,
  part: 0,
  parts: 0,
  error: '',
};
let state = empty;
const listeners = new Set<() => void>();
let line: SpeechSynthesisUtterance | undefined;
let audio: HTMLAudioElement | undefined;
let abort: AbortController | undefined;
let objectURL = '';
let sequence = 0;
let chunks: string[] = [];
let index = 0;
function update(patch: Partial<PlaybackState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}
export const playback = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  snapshot: () => state,
  serverSnapshot: () => empty,
};

// Bound by UTF-8 bytes rather than characters, preserving every spoken sentence.
export function splitSpeech(text: string) {
  const encoder = new TextEncoder();
  const result: string[] = [];
  let current = '',
    size = 0;
  for (const character of spokenText(text)) {
    const bytes = encoder.encode(character).length;
    if (size + bytes > 6000) {
      result.push(current);
      current = '';
      size = 0;
    }
    current += character;
    size += bytes;
  }
  if (current.trim()) result.push(current);
  return result;
}
function clearAudio() {
  if (line) {
    line.onend = null;
    line.onerror = null;
    line = undefined;
    speechSynthesis.cancel();
  }
  abort?.abort();
  abort = undefined;
  if (audio) {
    audio.onended = null;
    audio.ontimeupdate = null;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  audio = undefined;
  if (objectURL) URL.revokeObjectURL(objectURL);
  objectURL = '';
}
export function stopPlayback() {
  ++sequence;
  clearAudio();
  chunks = [];
  state = empty;
  listeners.forEach((listener) => listener());
}

export async function readResponse(id: string, text: string) {
  if (state.id === id) {
    if (state.status === 'playing') pausePlayback();
    else await resumePlayback();
    return;
  }
  stopPlayback();
  const closingVoice = closeActiveVoice();
  window.dispatchEvent(new CustomEvent('chat:audio-focus', { detail: 'read-aloud' }));
  const focus = sequence;
  await closingVoice;
  if (focus !== sequence) return;
  const device = deviceSpeech();
  chunks = device ? phrases(text) : splitSpeech(text);
  index = 0;
  update({ id, device, parts: chunks.length, part: 1 });
  if (!chunks.length) {
    update({ status: 'ended', error: 'There is no readable text in this response.' });
    return;
  }
  await playPart();
}
async function playPart() {
  const token = ++sequence;
  clearAudio();
  if (state.device) {
    const current = line = utterance(chunks[index], state.rate);
    update({ status: 'playing', part: index + 1, position: index, duration: chunks.length, error: '' });
    current.onend = () => {
      if (sequence !== token) return;
      line = undefined;
      if (index + 1 < chunks.length) { index++; void playPart(); }
      else update({ status: 'ended', position: chunks.length });
    };
    current.onerror = () => {
      if (sequence !== token) return;
      line = undefined;
      update({ status: 'paused', error: 'Check your device speech settings and try again.' });
    };
    speechSynthesis.speak(current);
    return;
  }
  abort = new AbortController();
  update({ status: 'loading', position: 0, duration: 0, part: index + 1, error: '' });
  try {
    const url = await speechURL(chunks[index], abort.signal);
    if (token !== sequence) {
      URL.revokeObjectURL(url);
      return;
    }
    objectURL = url;
    const player = new Audio(url);
    audio = player;
    player.playbackRate = state.rate;
    player.onloadedmetadata = () => {
      if (token === sequence)
        update({ duration: Number.isFinite(player.duration) ? player.duration : 0 });
    };
    player.ontimeupdate = () => {
      if (token === sequence) update({ position: player.currentTime });
    };
    player.onerror = () => {
      if (token === sequence)
        update({
          status: 'paused',
          error: 'Audio playback failed. Try playing this response again.',
        });
    };
    player.onended = () => {
      if (token !== sequence) return;
      if (++index < chunks.length) void playPart();
      else update({ status: 'ended', position: state.duration });
    };
    await player.play();
    if (token === sequence) update({ status: 'playing' });
  } catch (error) {
    if (token === sequence && (error as Error).name !== 'AbortError')
      update({
        status: 'paused',
        error: audio ? 'Press Play to listen.' : (error as Error).message,
      });
  }
}
export function pausePlayback() {
  if (line) { ++sequence; clearAudio(); }
  audio?.pause();
  if (state.id) update({ status: 'paused' });
}
export async function resumePlayback() {
  if (state.status === 'loading') return;
  if (!audio || state.status === 'ended') {
    if (state.status === 'ended') index = 0;
    await playPart();
    return;
  }
  try {
    await audio.play();
    update({ status: 'playing', error: '' });
  } catch {
    update({ error: 'Press Play to allow audio in this browser.' });
  }
}
export function seekPlayback(seconds: number) {
  if (state.device && chunks.length) {
    index = Math.max(0, Math.min(chunks.length - 1, Math.floor(seconds)));
    if (state.status === 'playing') void playPart();
    else update({ part: index + 1, position: index, status: 'paused' });
    return;
  }
  if (audio && state.duration) {
    audio.currentTime = Math.max(0, Math.min(seconds, state.duration));
    update({ position: audio.currentTime });
  }
}
export function setPlaybackRate(rate: number) {
  if (![0.75, 1, 1.25, 1.5, 2].includes(rate)) return;
  if (audio) audio.playbackRate = rate;
  update({ rate });
  if (state.device && line) void playPart();
}
