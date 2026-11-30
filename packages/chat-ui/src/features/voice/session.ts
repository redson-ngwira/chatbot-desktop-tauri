import type { Conversation, Message } from '../../shared/types';
export type VoicePhase = 'connecting' | 'listening' | 'thinking' | 'speaking' | 'muted' | 'error';
export interface VoiceCallbacks {
  phase: (value: VoicePhase) => void;
  caption: (speaker: 'user' | 'assistant', text: string) => void;
  error: (message: string) => void;
  connected: (conversation: Conversation) => void;
  saved: (conversation: Conversation, messages: Message[]) => void;
}
export interface VoiceConnection {
  start(): Promise<void>;
  mute(value: boolean): void;
  interrupt(): void;
  sendText(text: string): void;
  close(): Promise<void>;
  resumeAudio(): Promise<void>;
}
let active: VoiceConnection | undefined;
export function setActiveVoice(connection: VoiceConnection) {
  active = connection;
}
export async function closeActiveVoice() {
  const connection = active;
  active = undefined;
  await connection?.close();
}
