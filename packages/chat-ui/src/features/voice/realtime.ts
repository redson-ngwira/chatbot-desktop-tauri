import { api, post, APIError } from '../../shared/lib/api';
import type { Conversation, Message } from '../../shared/types';
import type { VoiceCallbacks, VoiceConnection } from './session';

type Turn = {
  id: string;
  userID: string;
  text: string;
  done: boolean;
  interrupted: boolean;
  saved: boolean;
};
type Configuration = {
  conversationId?: string;
  projectId?: string;
  model: string;
  disableMemory: boolean;
};
export class RealtimeVoice implements VoiceConnection {
  private peer?: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private media?: MediaStream;
  private audio?: HTMLAudioElement;
  private controller = new AbortController();
  private session = '';
  private closed = false;
  private expiry?: ReturnType<typeof setTimeout>;
  private users = new Map<string, string>();
  private turns = new Map<string, Turn>();
  private latestUser = '';
  private active = '';
  private queue: Promise<void> = Promise.resolve();
  private closePromise?: Promise<void>;
  constructor(
    private configuration: Configuration,
    private callbacks: VoiceCallbacks,
  ) {}
  async start() {
    if (!window.RTCPeerConnection || !navigator.mediaDevices?.getUserMedia)
      throw new Error('Live voice is unavailable in this browser.');
    this.callbacks.phase('connecting');
    const media = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (this.closed) {
      media.getTracks().forEach((track) => track.stop());
      return;
    }
    this.media = media;
    const peer = new RTCPeerConnection();
    this.peer = peer;
    const audio = new Audio();
    this.audio = audio;
    audio.autoplay = true;
    peer.ontrack = (event) => {
      audio.srcObject = event.streams[0] || new MediaStream([event.track]);
      void audio
        .play()
        .catch(() => this.callbacks.error('Tap the speaker button to allow voice playback.'));
    };
    peer.onconnectionstatechange = () => {
      if (!this.closed && ['failed', 'disconnected'].includes(peer.connectionState)) {
        this.callbacks.error('The voice connection was interrupted. Reconnect to continue.');
        this.callbacks.phase('error');
        void this.close();
      }
    };
    media.getTracks().forEach((track) => peer.addTrack(track, media));
    const channel = peer.createDataChannel('oai-events');
    this.channel = channel;
    channel.onopen = () => {
      if (!this.closed) this.callbacks.phase('listening');
    };
    channel.onmessage = (event) => {
      if (this.closed || typeof event.data !== 'string' || event.data.length > 256000) return;
      try {
        this.event(JSON.parse(event.data));
      } catch {
        this.callbacks.error('An invalid voice event was ignored.');
      }
    };
    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    const response = await api<{
      id: string;
      sdp: string;
      conversation: Conversation;
      expiresAt: number;
    }>('/voice/connect', {
      ...post({ ...this.configuration, sdp: peer.localDescription?.sdp }),
      signal: this.controller.signal,
    });
    this.session = response.id;
    if (this.closed) {
      await this.closeRemote();
      return;
    }
    await peer.setRemoteDescription({ type: 'answer', sdp: response.sdp });
    this.callbacks.connected(response.conversation);
    this.expiry = setTimeout(
      () => {
        this.callbacks.error(
          'This voice session has reached its time limit. Reconnect to continue.',
        );
        this.callbacks.phase('error');
        void this.close();
      },
      Math.max(0, response.expiresAt * 1000 - Date.now()),
    );
  }
  mute(value: boolean) {
    this.media?.getAudioTracks().forEach((track) => {
      track.enabled = !value;
    });
    this.callbacks.phase(value ? 'muted' : 'listening');
  }
  interrupt() {
    if (this.channel?.readyState !== 'open') return;
    const turn = this.turns.get(this.active);
    if (turn && !turn.done) {
      turn.interrupted = true;
      this.send({ type: 'response.cancel' });
    }
    this.send({ type: 'output_audio_buffer.clear' });
    this.callbacks.phase('listening');
  }
  sendText(text: string) {
    if (this.channel?.readyState !== 'open') {
      this.callbacks.error('Wait for voice to connect.');
      return;
    }
    this.interrupt();
    const id = crypto.randomUUID().replace(/-/g, '');
    this.latestUser = id;
    this.users.set(id, text);
    this.callbacks.caption('user', text);
    this.send({
      type: 'conversation.item.create',
      item: { id, type: 'message', role: 'user', content: [{ type: 'input_text', text }] },
    });
    this.send({ type: 'response.create' });
    this.callbacks.phase('thinking');
  }
  async resumeAudio() {
    await this.audio?.play();
  }
  private send(event: unknown) {
    if (this.channel?.readyState === 'open') this.channel.send(JSON.stringify(event));
  }
  private event(event: Record<string, any>) {
    switch (event.type) {
      case 'input_audio_buffer.speech_started':
        this.callbacks.phase('listening');
        break;
      case 'input_audio_buffer.speech_stopped':
        this.callbacks.phase('thinking');
        break;
      case 'input_audio_buffer.committed':
        if (typeof event.item_id === 'string') this.latestUser = event.item_id;
        break;
      case 'conversation.item.created':
      case 'conversation.item.added':
        if (event.item?.role === 'user' && typeof event.item.id === 'string')
          this.latestUser = event.item.id;
        break;
      case 'conversation.item.input_audio_transcription.completed':
        if (typeof event.item_id === 'string' && typeof event.transcript === 'string') {
          this.users.set(event.item_id, event.transcript.slice(0, 32000));
          this.callbacks.caption('user', event.transcript);
          this.flush();
        }
        break;
      case 'conversation.item.input_audio_transcription.failed':
        this.callbacks.error(
          'A transcript is unavailable for this turn. You can continue speaking, but that turn may not appear in chat history.',
        );
        break;
      case 'response.created':
        if (typeof event.response?.id === 'string') {
          this.active = event.response.id;
          this.turns.set(this.active, {
            id: this.active,
            userID: this.latestUser,
            text: '',
            done: false,
            interrupted: false,
            saved: false,
          });
        }
        break;
      case 'response.output_audio_transcript.delta':
      case 'response.audio_transcript.delta':
      case 'response.output_text.delta': {
        const turn = this.turns.get(event.response_id || this.active);
        if (turn && typeof event.delta === 'string') {
          turn.text = (turn.text + event.delta).slice(0, 64000);
          this.callbacks.caption('assistant', turn.text);
          this.callbacks.phase('speaking');
        }
        break;
      }
      case 'response.done': {
        const turn = this.turns.get(event.response?.id || this.active);
        if (!turn) break;
        const text = (event.response?.output || [])
          .flatMap((item: any) => item.content || [])
          .map((item: any) => item.transcript || item.text || '')
          .join('\n');
        if (text) turn.text = text.slice(0, 64000);
        turn.done = true;
        turn.interrupted ||= event.response?.status !== 'completed';
        this.flush();
        break;
      }
      case 'output_audio_buffer.stopped':
      case 'output_audio_buffer.cleared':
        this.callbacks.phase(this.media?.getAudioTracks()[0]?.enabled ? 'listening' : 'muted');
        break;
      case 'error':
        this.callbacks.error(
          'The voice provider could not complete that operation. Try again or reconnect.',
        );
        break;
    }
  }
  private flush() {
    if (!this.session) return;
    for (const turn of this.turns.values()) {
      const user = this.users.get(turn.userID);
      if (!turn.done || turn.saved || !user) continue;
      turn.saved = true;
      this.queue = this.queue.then(async () => {
        let failure: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const response = await api<{ conversation: Conversation; messages: Message[] }>(
              `/voice/sessions/${this.session}/turns`,
              {
                ...post({
                  responseId: turn.id,
                  user,
                  assistant: turn.text,
                  interrupted: turn.interrupted,
                }),
                signal: AbortSignal.timeout(8000),
              },
            );
            this.callbacks.saved(response.conversation, response.messages);
            return;
          } catch (error) {
            failure = error;
            if (error instanceof APIError && ![409, 429, 502, 503].includes(error.status)) break;
            await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
          }
        }
        this.callbacks.error(
          failure instanceof Error ? failure.message : 'A voice transcript could not be saved.',
        );
      });
    }
  }
  private async closeRemote() {
    if (!this.session) return;
    try {
      await api(`/voice/sessions/${this.session}`, {
        method: 'DELETE',
        signal: AbortSignal.timeout(6000),
        keepalive: true,
      });
    } catch {
      this.callbacks.error(
        'Voice ended locally. Server cleanup will retry closing the provider session.',
      );
    }
  }
  close(): Promise<void> {
    if (this.closePromise) return this.closePromise;
    this.closed = true;
    this.controller.abort();
    clearTimeout(this.expiry);
    const current = this.turns.get(this.active);
    if (current && !current.done) {
      current.done = true;
      current.interrupted = true;
    }
    this.flush();
    this.media?.getTracks().forEach((track) => track.stop());
    this.channel?.close();
    this.peer?.close();
    if (this.audio) {
      this.audio.pause();
      this.audio.srcObject = null;
    }
    this.closePromise = this.queue.then(() => this.closeRemote());
    return this.closePromise;
  }
}
