// Pure composer logic: trigger detection, token insertion at caret,
// model filtering, mode cycling, and the send/queue/steer key machine.
// Cursor semantics (docs): `@` opens @-mentions, `/` opens shortcut
// commands/skills, Shift+Tab rotates modes, Cmd/Ctrl+/ cycles models,
// Enter sends (or queues while running), Cmd/Ctrl+Enter force-sends.
// Kept dependency-free so `node --test` can exercise it directly.

export type ComposerMode = 'code' | 'ask' | 'plan' | 'debug' | 'multitask';

export const MODE_ORDER: ComposerMode[] = ['code', 'ask', 'plan', 'debug', 'multitask'];

/**
 * Placeholder shown while a non-default mode chip is attached
 * (screenshots 00_43_31+: "Debug issues", "Coordinate tasks",
 * "Ask questions"). Code mode returns null -> rotating tips.
 */
export const MODE_PLACEHOLDERS: Record<ComposerMode, string | null> = {
  code: null,
  ask: 'Ask questions',
  plan: 'Plan changes',
  debug: 'Debug issues',
  multitask: 'Coordinate tasks',
};

/**
 * Mode-chip classes per UI-SPEC palette: Plan orange, Debug
 * pink/red, Ask green, Multitask purple (styles in composer.css,
 * labels/icons unchanged in ModePanel/Composer).
 */
export const MODE_CHIP_CLASS: Record<Exclude<ComposerMode, 'code'>, string> = {
  plan: 'cm-mode-chip cm-mode-chip--plan',
  debug: 'cm-mode-chip cm-mode-chip--debug',
  multitask: 'cm-mode-chip cm-mode-chip--multitask',
  ask: 'cm-mode-chip cm-mode-chip--ask',
};

export function cycleMode(mode: ComposerMode, dir: 1 | -1 = 1): ComposerMode {
  const i = MODE_ORDER.indexOf(mode);
  const next = (i + dir + MODE_ORDER.length) % MODE_ORDER.length;
  return MODE_ORDER[next] ?? 'code';
}

export interface ModelOption {
  id: string;
  name: string;
  /** Muted right-hand fact/effort label, e.g. "Medium". */
  fact?: string;
  /** Set when the catalog marks this model unavailable (shown muted). */
  unavailable?: string;
}

/** Case-insensitive substring filter over model name + fact. */
export function filterModels(models: ModelOption[], query: string): ModelOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...models];
  return models.filter(
    (m) => m.name.toLowerCase().includes(q) || (m.fact ?? '').toLowerCase().includes(q),
  );
}

export type TriggerKind = 'mention' | 'slash';

/**
 * Find an unfinished `@token` / `/token` trigger immediately before the
 * caret. The trigger char must sit at value start or after whitespace,
 * and no whitespace may appear between it and the caret.
 */
export function detectTrigger(
  value: string,
  caret: number,
): { kind: TriggerKind; start: number; query: string } | null {
  const before = value.slice(0, Math.max(0, caret));
  for (let i = before.length - 1; i >= 0; i -= 1) {
    const ch = before[i];
    if (ch === '@' || ch === '/') {
      const prev = i === 0 ? ' ' : before[i - 1];
      if (prev === ' ' || prev === '\n' || prev === '\t') {
        return {
          kind: ch === '@' ? 'mention' : 'slash',
          start: i,
          query: before.slice(i + 1),
        };
      }
      return null;
    }
    if (ch === ' ' || ch === '\n' || ch === '\t') return null;
  }
  return null;
}

/**
 * Replace the trigger token ending at `caret` (or just insert at caret
 * when there is none) with `token` followed by a trailing space.
 * Returns the new value and the caret position after the inserted token.
 */
export function insertTokenAtCaret(
  value: string,
  caret: number,
  token: string,
): { value: string; caret: number } {
  const trigger = detectTrigger(value, caret);
  const start = trigger ? trigger.start : Math.max(0, Math.min(caret, value.length));
  const insert = token.endsWith(' ') ? token : `${token} `;
  const next = value.slice(0, start) + insert + value.slice(Math.max(0, caret));
  return { value: next, caret: start + insert.length };
}

/**
 * Send-key state machine, mirroring Cursor docs ("Steer a running
 * agent" / "Queued messages", https://cursor.com/docs/agent/overview):
 * - not running: Enter sends, Cmd/Ctrl+Enter force-sends, Shift+Enter newline
 * - running: Enter queues (default) / steers at next tool call,
 *   Cmd/Ctrl+Enter sends immediately (interrupt), Shift+Enter newline
 */
export type SendAction = 'send' | 'force-send' | 'queue-or-steer' | 'newline' | 'none';

export function resolveSendKey(input: {
  key: string;
  isSending: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  hasText: boolean;
}): SendAction {
  if (input.key !== 'Enter') return 'none';
  if (input.shiftKey) return 'newline';
  if (!input.hasText) return 'none';
  const force = Boolean(input.metaKey || input.ctrlKey);
  if (input.isSending) return force ? 'force-send' : 'queue-or-steer';
  return force ? 'force-send' : 'send';
}

/**
 * A context reference chip attached inside the composer card, as shown
 * when an editor selection is added to chat (Cursor screenshots
 * 23_53_40+): `risk.py L127-130`. Pure label/dedupe helpers live here.
 */
export interface ContextChip {
  id: string;
  file: string;
  startLine: number;
  endLine: number;
  /** A diff reference may describe lines outside the current file version. */
  referenceOnly?: boolean;
}

export function workspaceContextFiles(chips: ContextChip[]): ContextChip[] {
  return chips.filter((chip) => !chip.referenceOnly).slice(0, 4);
}

export function contextChipLabel(chip: ContextChip): string {
  return chip.startLine === chip.endLine
    ? `${chip.file} L${chip.startLine}`
    : `${chip.file} L${chip.startLine}-${chip.endLine}`;
}

/** Append unless an identical reference is already attached. */
export function withContextChip(chips: ContextChip[], chip: ContextChip): ContextChip[] {
  if (chips.some((c) => c.id === chip.id)) return chips;
  return [...chips, chip];
}

export function withoutContextChip(chips: ContextChip[], id: string): ContextChip[] {
  return chips.filter((c) => c.id !== id);
}

/**
 * Serialise composer context into the text sent to the model. The host
 * `agent_send_message` takes mode as a typed execution argument. File
 * references and uploads are still prompt context, so keeping this
 * serializer pure makes that wire format predictable.
 *
 * Format: a short `[mode: x]` directive (non-code modes only), then
 * `@path:Lx-Ly` reference lines, then `attachment: name (id)` lines.
 * Never include upload ids that are not done (uploads still in flight).
 */
export function augmentSendText(
  text: string,
  context: {
    mode: ComposerMode;
    chips?: ContextChip[];
    attachments?: Pick<AttachmentChip, 'name' | 'status' | 'uploadId'>[];
  },
): string {
  const lines: string[] = [];
  if (context.mode !== 'code') lines.push(`[mode: ${context.mode}]`);
  for (const chip of context.chips ?? []) lines.push(`@${contextChipLabel(chip)}`);
  for (const attachment of context.attachments ?? []) {
    if (attachment.status === 'done') {
      lines.push(`attachment: ${attachment.name}${attachment.uploadId ? ` (${attachment.uploadId})` : ''}`);
    } else if (attachment.status === 'error') {
      lines.push(`attachment: ${attachment.name} (upload failed: omitted)`);
    }
  }
  return lines.length === 0 ? text : `${text.trim()}\n\n${lines.join('\n')}`;
}

/**
 * A file attachment chip in the composer card. `done` carries the
 * upload id returned by the upload port; only done chips are sendable.
 */
export interface AttachmentChip {
  id: string;
  name: string;
  status: 'uploading' | 'done' | 'error';
  uploadId?: string;
  error?: string;
}

/** Append unless an attachment with this id is already present. */
export function withAttachment(list: AttachmentChip[], chip: AttachmentChip): AttachmentChip[] {
  return list.some((c) => c.id === chip.id) ? list : [...list, chip];
}

/** Patch one attachment (upload settle) by id; unknown ids are no-ops. */
export function updateAttachment(
  list: AttachmentChip[], id: string, patch: Partial<AttachmentChip>,
): AttachmentChip[] {
  return list.map((c) => (c.id === id ? { ...c, ...patch } : c));
}

export function withoutAttachment(list: AttachmentChip[], id: string): AttachmentChip[] {
  return list.filter((c) => c.id !== id);
}

/** Upload ids of successfully uploaded attachments, in chip order. */
export function sendableAttachmentIds(list: AttachmentChip[]): string[] {
  return list.filter((c) => c.status === 'done' && c.uploadId).map((c) => c.uploadId as string);
}

/** What the round send button does on click, given local run state. */
export type SendButtonAction = 'send' | 'stop' | 'none';

export function resolveSendButton(input: {
  isSending: boolean;
  hasText: boolean;
}): SendButtonAction {
  if (input.isSending && !input.hasText) return 'stop';
  if (input.hasText) return 'send';
  return 'none';
}

/**
 * Follow-up queue (Cursor parity: Enter while a turn runs queues the
 * message; the host drains queued texts after each turn). The cap
 * mirrors the host `MAX_QUEUED_MESSAGES` (src-tauri agent queue) so
 * the local refusal and the host refusal agree; the host stays
 * authoritative and its rejection still surfaces when the local
 * display list is stale.
 */
export const MAX_QUEUED_MESSAGES = 16;

export interface QueuedMessage {
  id: string;
  text: string;
}

/**
 * Append one queued message (text trimmed). Blank texts, duplicate
 * ids and appends past the cap are no-ops returning the SAME list
 * reference, so callers can detect a refusal by identity.
 */
export function withQueuedMessage(list: QueuedMessage[], message: QueuedMessage): QueuedMessage[] {
  const text = message.text.trim();
  if (text === '' || list.length >= MAX_QUEUED_MESSAGES) return list;
  if (list.some((m) => m.id === message.id)) return list;
  return [...list, { id: message.id, text }];
}

export function withQueuedText(list: QueuedMessage[], text: string, id: string): QueuedMessage[] {
  return withQueuedMessage(list, { id, text });
}

/** Remove one queued message by id; unknown ids return the same list contents. */
export function withoutQueuedMessage(list: QueuedMessage[], id: string): QueuedMessage[] {
  return list.filter((m) => m.id !== id);
}

/** Queued texts in FIFO order (the host `agent_queued_messages` shape). */
export function queuedMessageTexts(list: QueuedMessage[]): string[] {
  return list.map((m) => m.text);
}

/**
 * Display items for a host string list (no ids on the wire): stable
 * per-position ids `host-<index>` so chip removal can address the
 * entry by its index. Blank entries drop; the cap trims the tail.
 */
export function hostQueuedMessages(texts: string[]): QueuedMessage[] {
  const items: QueuedMessage[] = [];
  texts.forEach((text, index) => {
    if (text.trim() !== '' && items.length < MAX_QUEUED_MESSAGES) {
      items.push({ id: `host-${index}`, text });
    }
  });
  return items;
}

export function resolvePromptMode(text: string, selected: ComposerMode): { text: string; mode: ComposerMode } {
  const command = /^\/(agent|ask|plan|debug|multitask)\s+([\s\S]+)$/i.exec(text.trim());
  const mode = command?.[1].toLowerCase();
  if (command && mode) {
    return { text: command[2].trim(), mode: mode === 'agent' ? 'code' : mode as ComposerMode };
  }
  return { text: text.trim(), mode: selected };
}

export function suggestComposerMode(text: string, selected: ComposerMode): 'ask' | 'plan' | 'debug' | null {
  if (selected !== 'code' || text.trim().startsWith('/')) return null;
  const prompt = text.trim();
  if (/^(?:please\s+)?(?:make|write|draft|create|outline) (?:me )?(?:an? )?(?:implementation )?plan\b/i.test(prompt)) return 'plan';
  if (/^(?:please\s+)?(?:diagnose|investigate)\b/i.test(prompt) && !/\b(?:fix|repair|change)\b/i.test(prompt)) return 'debug';
  if (/^(?:please\s+)?(?:explain|tell me|what does|how does)\b/i.test(prompt) && !/\b(?:fix|implement|edit|build)\b/i.test(prompt)) return 'ask';
  return null;
}
