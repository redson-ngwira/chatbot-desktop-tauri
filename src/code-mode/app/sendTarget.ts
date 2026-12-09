// Send-target resolution for the landing composer (pure, unit-tested
// beside this module): a send with no active session must START a
// chat (Cursor-like), never drop the message. Without this, Enter in
// the empty-state composer set the composer's local sending state
// while CodeApp silently returned on activeSessionId === null — the
// stop button spun forever and nothing was sent.
import type { ComposerMode, ContextChip, SendAction } from '../composer/composerLogic.ts';
import type { CodeDataSource, SendOptions } from './data.ts';

/** Composer options carried with a send. The host agent_send_message has
 * no mode/attachment/action params, so mode/chips/attachments reach the
 * model through `augmentSendText` in the prompt; these typed fields ride
 * along for a future structured host param and for local metadata. */
export interface CodeSendOptions extends SendOptions {
  /** Plain text before augmentation; drives the optimistic session title. */
  titleText?: string;
  /** Force-send (interrupt) vs queued steer; the host has no action param. */
  action?: Extract<SendAction, 'send' | 'force-send' | 'queue-or-steer'>;
  mode?: ComposerMode;
  chips?: ContextChip[];
}

/** Active session id, or a freshly created session's id (bound to the
 * currently selected workspace root by the data source). */
export function sendTargetSession(
  data: Pick<CodeDataSource, 'createSession'>,
  activeSessionId: string | null,
): string {
  return activeSessionId ?? data.createSession().id;
}

/** Send `text`, auto-creating the target session when none is active.
 * Returns the session id the message went to so the caller can
 * activate it (mirrors the AutomationsPane.runNow pattern). */
export function sendWithAutoCreate(
  data: CodeDataSource,
  activeSessionId: string | null,
  text: string,
  opts?: CodeSendOptions,
): string {
  const targetId = sendTargetSession(data, activeSessionId);
  data.send(targetId, text, opts);
  return targetId;
}
