import { spokenText } from '../../shared/lib/media';
import type { Message } from '../../shared/types';
import type { VoiceCallbacks, VoiceConnection } from './session';

type Recognition = {
  lang: string;
  onresult: (event: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void;
  onerror: (event: {error: string}) => void;
  onend: () => void;
  start(): void;
  abort(): void;
};
type Constructor = new () => Recognition;
function recognizer() {
  const scope = globalThis as typeof globalThis & { SpeechRecognition?: Constructor; webkitSpeechRecognition?: Constructor };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}
export function deviceSpeech() {
  return typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
}
export function deviceVoice() { return deviceSpeech() && !!recognizer(); }

export function phrases(text: string) {
  const parts: string[] = [];
  let part = '';
  for (const word of spokenText(text).split(/\s+/u)) {
    if (!word) continue;
    if (part && (part.length + word.length > 185 || /[.!?。！？]$/u.test(part))) {
      parts.push(part);
      part = '';
    }
    if (word.length > 185) {
      const chars = Array.from(word);
      for (let i = 0; i < chars.length; i += 180) parts.push(chars.slice(i, i + 180).join(''));
    } else part += (part ? ' ' : '') + word;
  }
  if (part) parts.push(part);
  return parts;
}

export function utterance(text: string, rate = 1) {
  const line = new SpeechSynthesisUtterance(text);
  const lang = navigator.language.split('-')[0];
  const voice = speechSynthesis.getVoices().find(v => v.localService && v.lang.split('-')[0] === lang);
  if (voice) line.voice = voice;
  line.lang = voice?.lang || navigator.language;
  line.rate = rate;
  return line;
}

// One explicit microphone activation per turn. Never listen during playback.
export class DeviceVoice implements VoiceConnection {
  private mic?: Recognition;
  private revision = 0;
  private closed = false;
  private waiting = false;
  private speaking = false;
  constructor(private events: VoiceCallbacks,
    private turn: (text: string) => Promise<Message | undefined>,
    private stop: () => void) {}
  async start() { this.events.phase('muted'); }
  private release() {
    const mic = this.mic;
    this.mic = undefined;
    mic?.abort();
  }
  private fail(message: string) {
    this.release();
    this.events.error(message);
    this.events.phase('muted');
  }
  mute(value: boolean) {
    if (this.closed || this.waiting || this.speaking) return;
    this.release();
    if (value) return this.events.phase('muted');
    const Input = recognizer();
    if (!Input) return this.fail('Voice input is unavailable. Type a message instead.');
    const mic = this.mic = new Input();
    mic.lang = navigator.language;
    mic.onresult = event => {
      if (this.mic !== mic) return;
      const text = event.results[0]?.[0]?.transcript.trim();
      if (text) this.sendText(text);
    };
    mic.onerror = event => {
      if (this.mic === mic) this.fail(event.error === 'not-allowed'
        ? 'Allow microphone access in browser settings.' : 'No speech recognized. Tap the mic to retry.');
    };
    mic.onend = () => {
      if (this.mic === mic) { this.mic = undefined; this.events.phase('muted'); }
    };
    try {
      this.events.error('');
      mic.start();
      this.events.phase('listening');
    } catch { this.fail('Could not start the microphone.'); }
  }
  sendText(text: string) {
    if (this.closed || this.waiting || this.speaking || !text.trim()) return;
    this.release();
    const revision = ++this.revision;
    this.waiting = true;
    this.events.error('');
    this.events.caption('user', text);
    this.events.caption('assistant', '');
    this.events.phase('thinking');
    void this.turn(text).then(message => {
      if (revision !== this.revision) return;
      this.waiting = false;
      if (!message || message.status !== 'complete') return this.fail('Reply interrupted. Try again.');
      this.events.caption('assistant', message.content);
      const queue = phrases(message.content);
      const next = () => {
        if (revision !== this.revision) return;
        const part = queue.shift();
        this.speaking = !!part;
        if (!part) return this.events.phase('muted');
        this.events.phase('speaking');
        const line = utterance(part);
        line.onend = next;
        line.onerror = () => {
          if (revision !== this.revision) return;
          this.speaking = false;
          this.fail('Playback unavailable. Your reply is in chat.');
        };
        speechSynthesis.speak(line);
      };
      next();
    }).catch(() => {
      if (revision !== this.revision) return;
      this.waiting = this.speaking = false;
      this.fail('Could not finish this turn. Try again.');
    });
  }
  interrupt() {
    ++this.revision;
    this.release();
    if (this.waiting) this.stop();
    if (this.speaking) speechSynthesis.cancel();
    this.waiting = this.speaking = false;
    if (!this.closed) this.events.phase('muted');
  }
  async close() { this.closed = true; this.interrupt(); }
  async resumeAudio() { speechSynthesis.resume(); }
}
