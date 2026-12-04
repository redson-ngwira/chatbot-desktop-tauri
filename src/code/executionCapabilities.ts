import { invoke } from '@tauri-apps/api/core';

export interface ExecutionCapabilities {
  checks: string[];
  commands: string[];
  workspaceCommands: boolean;
  directoryCreation?: boolean;
}

export const noExecution: ExecutionCapabilities = { checks: [], commands: [], workspaceCommands: false };

export async function readExecutionCapabilities(): Promise<ExecutionCapabilities> {
  return invoke<ExecutionCapabilities>('code_execution_capabilities').catch(() => noExecution);
}
