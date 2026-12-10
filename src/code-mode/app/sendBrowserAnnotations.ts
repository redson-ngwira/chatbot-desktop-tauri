import type { CodeDataSource } from './data.ts';
import { sendTargetSession } from './sendTarget.ts';

/** Keep browser feedback with the conversation that owns the preview. */
export async function sendBrowserAnnotations(
  data: CodeDataSource,
  sessionId: string | null,
  text: string,
  activateSession: (id: string) => void,
): Promise<void> {
  if (!text.trim()) return;
  const target = sendTargetSession(data, sessionId);
  const options = { mode: 'code', titleText: 'Browser feedback' } as const;
  if (data.isSending?.(target)) {
    if (!data.queueMessage) throw new Error('Wait for the current turn to finish.');
    await data.queueMessage(target, text, options);
  } else {
    data.send(target, text, options);
  }
  if (target !== sessionId) activateSession(target);
}
