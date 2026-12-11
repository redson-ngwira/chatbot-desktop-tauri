// Composer prop/context types (split from Composer.tsx).

import type { CodeDataSource, QueueOptions } from '../app/data.ts';
import type { MentionFile } from './MentionMenu.tsx';
import type { SelectionRef } from '../panes/paneModel.ts';
import type {
  AttachmentChip, ComposerMode, ContextChip, ModelOption, SendAction,
} from './composerLogic.ts';

export interface ComposerSendContext {
  mode: ComposerMode;
  modelId: string;
  action: Exclude<SendAction, 'newline' | 'none'>;
  /** Editor-selection references attached to this send (parent-owned). */
  chips: ContextChip[];
  /** File attachments staged for this send (done ones carry upload ids). */
  attachments: AttachmentChip[];
}

export interface ComposerProps {
  data?: CodeDataSource;
  skillWorkspace?: string;
  promptSeed?: { text: string; nonce: number };
  /** Host-owned streaming state; when set, drives the stop/sending UI. */
  externalSending?: boolean;
  files?: MentionFile[];
  models?: ModelOption[];
  /** Editor-selection reference chips rendered inside the card. */
  chips?: ContextChip[];
  onRemoveChip?: (id: string) => void;
  /** Drop target for editor/diff line selections dragged onto the composer. */
  onAddSelectionRef?: (ref: SelectionRef) => void;
  /** Session for host-backed queueing + sending state; queue props below wire the controlled follow-up queue. */
  sessionId?: string | null; queuedMessages?: string[];
  onQueueMessage?: (text: string, options?: QueueOptions) => Promise<unknown> | void;
  onRemoveQueued?: (index: number) => void;
  initialMode?: ComposerMode;
  initialModelId?: string;
  /** Seed text applied on mount (starter suggestions remount to reseed). */
  initialText?: string;
  /** Show the "This Computer" environment row under the card. */
  locationRow?: boolean;
  /** MCP panel Manage action (host opens Customize MCPs); absent = disabled. */
  onOpenMcpManage?: () => void;
  onSend?: (text: string, context: ComposerSendContext) => void;
  /** Opens the Canvas pane after a `/canvas…` send (host wires pane activation). */
  onOpenCanvas?: () => void;
  onStop?: () => void;
  onModeChange?: (mode: ComposerMode) => void;
  onModelChange?: (model: ModelOption) => void;
}
