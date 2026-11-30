import { useEffect, useRef, useState } from 'react';
import { Keyboard, LoaderCircle, Mic, MicOff, PhoneOff, Square, Volume2 } from 'lucide-react';
import { api } from '../../shared/lib/api';
import type { Conversation, Message } from '../../shared/types';
import NavigationGlyph from '../../shared/brand/NavigationGlyph';
import { stopPlayback } from './playback';
import { StandardVoice } from './standard';
import { RealtimeVoice } from './realtime';
import {
  setActiveVoice,
  type VoiceConnection,
  type VoicePhase,
  type VoiceCallbacks,
} from './session';

interface Props {
  conversation?: Conversation | null;
  model: string;
  projectId: string;
  disableMemory: boolean;
  onEnd: () => void;
  onWork: (text: string) => void;
  onStopTurn: () => void;
  onTurn: (text: string) => Promise<Message | undefined>;
  onConversation: (conversation: Conversation) => void;
  onSaved: (conversation: Conversation, messages: Message[]) => void;
}
type Options = { realtime: boolean; standard: boolean; dictation: boolean };
export default function VoiceDock(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const connection = useRef<VoiceConnection | undefined>(undefined);
  const [options, setOptions] = useState<Options>();
  const [phase, setPhase] = useState<VoicePhase>('connecting');
  const [mode, setMode] = useState<'live' | 'standard'>('standard');
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState('');
  const [user, setUser] = useState('');
  const [reply, setReply] = useState('');
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [retry, setRetry] = useState(0);
  const forceStandard = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    stopPlayback();
    const callbacks: VoiceCallbacks = {
      phase: (value) => {
        if (alive) setPhase(value);
      },
      caption: (speaker, value) => {
        if (alive) (speaker === 'user' ? setUser : setReply)(value);
      },
      error: (value) => {
        if (alive) setError(value);
      },
      connected: (value) => latest.current.onConversation(value),
      saved: (conversation, messages) => latest.current.onSaved(conversation, messages),
    };
    void api<Options>('/voice/options', { signal: controller.signal })
      .then(async (value) => {
        if (!alive) return;
        setOptions(value);
        const live = value.realtime && !forceStandard.current;
        if (!live && !value.standard)
          throw new Error('Voice is not configured on this server. You can continue in text.');
        setMode(live ? 'live' : 'standard');
        setPhase('connecting');
        setError('');
        const current = latest.current;
        const voice: VoiceConnection = live
          ? new RealtimeVoice(
              {
                conversationId: current.conversation?.id || '',
                projectId: current.projectId,
                model: current.model,
                disableMemory: current.disableMemory,
              },
              callbacks,
            )
          : new StandardVoice(
              callbacks,
              (value) => latest.current.onTurn(value),
              () => latest.current.onStopTurn(),
            );
        connection.current = voice;
        setActiveVoice(voice);
        await voice.start();
      })
      .catch((error) => {
        if (alive && error.name !== 'AbortError') {
          void connection.current?.close();
          setError(error.message);
          setPhase('error');
        }
      });
    const audioFocus = (event: Event) => {
      if ((event as CustomEvent).detail === 'read-aloud') latest.current.onEnd();
    };
    const pageHide = () => {
      void connection.current?.close();
    };
    window.addEventListener('pagehide', pageHide);
    window.addEventListener('chat:audio-focus', audioFocus);
    return () => {
      alive = false;
      controller.abort();
      window.removeEventListener('pagehide', pageHide);
      window.removeEventListener('chat:audio-focus', audioFocus);
      void connection.current?.close();
    };
  }, [retry]);
  const label = muted
    ? 'Microphone muted'
    : {
        connecting: 'Connecting voice…',
        listening: 'Listening',
        thinking: 'Thinking…',
        speaking: 'Speaking',
        muted: 'Microphone muted',
        error: 'Voice could not connect',
      }[phase];
  return (
    <section className="voice-dock" aria-label="Voice conversation">
      <div className="voice-dock-header">
        <span className={`voice-indicator ${muted ? 'muted' : phase}`} aria-hidden="true">
          <NavigationGlyph name="voice" size={24} />
        </span>
        <div>
          <strong role="status">{label}</strong>
          <small>
            {mode === 'live'
              ? 'Live voice · browsing and file tools unavailable'
              : 'Standard voice · replies take a moment'}
          </small>
        </div>
        <button
          className="voice-end"
          aria-label="End voice conversation"
          title="End voice"
          onClick={props.onEnd}
        >
          <PhoneOff size={18} />
        </button>
      </div>
      {(user || reply) && (
        <div className="voice-captions" aria-label="Voice captions">
          {user && (
            <p>
              <span>You</span>
              {user}
            </p>
          )}
          {reply && (
            <p>
              <span>Redchats</span>
              {reply}
            </p>
          )}
        </div>
      )}
      <div className="voice-dock-controls">
        <button
          className={`icon-button ${muted ? 'voice-muted' : ''}`}
          aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
          aria-pressed={muted}
          disabled={phase === 'connecting' || phase === 'error'}
          onClick={() => {
            const value = !muted;
            setMuted(value);
            connection.current?.mute(value);
          }}
        >
          {muted ? <MicOff size={20} /> : <Mic size={20} />}
        </button>
        {(phase === 'speaking' || phase === 'thinking') && (
          <button className="voice-interrupt" onClick={() => connection.current?.interrupt()}>
            <Square size={12} fill="currentColor" />
            Interrupt
          </button>
        )}
        {user.trim() && (
          <button className="voice-interrupt" onClick={() => props.onWork(user.trim())}>
            Continue in Work
          </button>
        )}
        <button
          className="icon-button"
          aria-label="Enable voice playback"
          title="Enable voice playback"
          onClick={() =>
            void connection.current
              ?.resumeAudio()
              .catch(() => setError('Audio is blocked. Allow playback in your browser.'))
          }
        >
          <Volume2 size={19} />
        </button>
        <button
          className="icon-button"
          aria-label={typing ? 'Hide text input' : 'Type in voice conversation'}
          aria-pressed={typing}
          onClick={() => setTyping(!typing)}
        >
          <Keyboard size={20} />
        </button>
        {phase === 'connecting' && <LoaderCircle className="spin" size={17} />}
      </div>
      {typing && (
        <form
          className="voice-text-input"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) {
              connection.current?.sendText(text.trim());
              setText('');
            }
          }}
        >
          <input
            aria-label="Message in voice conversation"
            placeholder="Type a message"
            value={text}
            maxLength={8000}
            onChange={(event) => setText(event.target.value)}
            disabled={phase === 'connecting' || phase === 'error'}
          />
          <button
            className="secondary-button small"
            disabled={!text.trim() || phase === 'connecting' || phase === 'error'}
          >
            Send
          </button>
        </form>
      )}
      {error && (
        <div className="voice-error" role="status">
          <p>{error}</p>
          {phase === 'error' && (
            <button
              className="text-link"
              onClick={() => {
                setMuted(false);
                setRetry((value) => value + 1);
              }}
            >
              Reconnect
            </button>
          )}
          {mode === 'live' && options?.standard && (
            <button
              className="text-link"
              onClick={() => {
                forceStandard.current = true;
                setMuted(false);
                setRetry((value) => value + 1);
              }}
            >
              Use standard voice
            </button>
          )}
        </div>
      )}
    </section>
  );
}
