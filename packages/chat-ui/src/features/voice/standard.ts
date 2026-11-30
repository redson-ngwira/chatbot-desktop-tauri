import { transcribeRecording, speechURL } from '../../shared/lib/media';
import type { Message } from '../../shared/types';
import { MicrophoneCapture } from './capture';
import { splitSpeech } from './playback';
import type { VoiceCallbacks, VoiceConnection } from './session';

export class StandardVoice implements VoiceConnection {
  private mic?: MicrophoneCapture;
  private abort?: AbortController;
  private audio?: HTMLAudioElement;
  private token = 0;
  private closed = false;
  private muted = false;
  constructor(
    private callbacks: VoiceCallbacks,
    private turn: (text: string) => Promise<Message | undefined>,
    private stopTurn: () => void,
  ) {}
  async start() {
    this.callbacks.phase('connecting');
    this.mic = new MicrophoneCapture({
      onSpeech: () => this.interrupt(),
      onRecording: (blob) => void this.process(blob),
      onError: (message) => {
        this.callbacks.error(message);
        this.callbacks.phase('error');
        void this.close();
      },
    });
    await this.mic.start();
    if (!this.closed) this.callbacks.phase('listening');
  }
  mute(value: boolean) {
    this.muted = value;
    this.mic?.setMuted(value);
    this.callbacks.phase(value ? 'muted' : 'listening');
  }
  interrupt() {
    ++this.token;
    this.abort?.abort();
    this.audio?.pause();
    this.mic?.assistantSpeaking(false);
    this.stopTurn();
    if (!this.closed) this.callbacks.phase(this.muted ? 'muted' : 'listening');
  }
  sendText(text: string) {
    this.interrupt();
    void this.process(undefined, text);
  }
  async resumeAudio() {
    if (this.audio) await this.audio.play();
  }
  async close() {
    if (this.closed) return;
    this.closed = true;
    this.interrupt();
    this.mic?.close();
  }
  private async process(recording?: Blob, typed?: string) {
    if (this.closed) return;
    this.interrupt();
    const token = this.token;
    this.abort = new AbortController();
    const signal = this.abort.signal;
    this.callbacks.phase('thinking');
    try {
      const text = typed || (await transcribeRecording(recording!, signal));
      if (this.closed || token !== this.token) return;
      this.callbacks.caption('user', text);
      const reply = await this.turn(text);
      if (this.closed || token !== this.token) return;
      if (!reply || reply.status !== 'complete')
        throw new Error('The response did not finish. Your chat contains the available text.');
      this.callbacks.caption('assistant', reply.content);
      for (const part of splitSpeech(reply.content)) {
        const url = await speechURL(part, signal);
        if (this.closed || token !== this.token) {
          URL.revokeObjectURL(url);
          return;
        }
        try {
          const audio = new Audio(url);
          this.audio = audio;
          this.mic?.assistantSpeaking(true);
          this.callbacks.phase('speaking');
          await new Promise<void>((resolve, reject) => {
            const aborted = () => {
              audio.pause();
              reject(new DOMException('Interrupted', 'AbortError'));
            };
            signal.addEventListener('abort', aborted, { once: true });
            const done = () => {
              signal.removeEventListener('abort', aborted);
              resolve();
            };
            audio.onended = done;
            audio.onerror = () => {
              signal.removeEventListener('abort', aborted);
              reject(new Error('Voice playback failed.'));
            };
            void audio.play().catch(() => {
              this.callbacks.error('Tap the speaker button to allow voice playback.');
            });
          });
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      if (token === this.token) {
        this.mic?.assistantSpeaking(false);
        this.callbacks.phase(this.muted ? 'muted' : 'listening');
      }
    } catch (error) {
      if (!this.closed && token === this.token && (error as Error).name !== 'AbortError') {
        this.mic?.assistantSpeaking(false);
        this.callbacks.error((error as Error).message);
        this.callbacks.phase(this.muted ? 'muted' : 'listening');
      }
    }
  }
}
