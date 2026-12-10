import { invoke } from '@tauri-apps/api/core';

export interface EditUndoStatus {
  messageId: string;
  state: 'available' | 'changed' | 'restored';
  createdFile: boolean;
}

export function listEditUndoStatus(sessionId: string, messageIds: string[]): Promise<EditUndoStatus[]> {
  return invoke('agent_edit_undo_status', { sessionId, messageIds });
}

export function undoAgentEdit(sessionId: string, messageId: string): Promise<void> {
  return invoke('agent_undo_edit', { sessionId, messageId });
}
