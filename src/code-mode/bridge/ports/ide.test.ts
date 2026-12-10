// agent_open_in_editor port: command name passes through, result
// untouched, host rejections propagate (no fabricated success). The
// workspace resolver reads agent_current_dir first; the leaf folder
// name is never passed as a path.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { agentOpenInEditor, agentWorkspacePath, openWorkspaceInEditor } from './ide.ts';

interface Call {
  command: string;
  args: Record<string, unknown>;
}

function recorder(result: unknown = null): {
  calls: Call[];
  invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
} {
  const calls: Call[] = [];
  const invoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args: args ?? {} });
    return result as T;
  };
  return { calls, invoke };
}

describe('agent_open_in_editor port pass-through', () => {
  it('invokes with the absolute path and returns the host result untouched', async () => {
    const { calls, invoke } = recorder('/home/vincent/projects/chatbot/desktop-tauri');
    const result = await agentOpenInEditor('/home/vincent/projects/chatbot/desktop-tauri', invoke);
    assert.equal(result, '/home/vincent/projects/chatbot/desktop-tauri');
    assert.deepEqual(calls, [
      { command: 'agent_open_in_editor', args: { path: '/home/vincent/projects/chatbot/desktop-tauri' } },
    ]);
  });

  it('propagates host rejections unchanged', async () => {
    const failing = async <T>(_command: string, _args?: Record<string, unknown>): Promise<T> => {
      throw new Error('no editor configured');
    };
    let message = '';
    try {
      await agentOpenInEditor('/tmp/proj', failing);
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'no editor configured');
  });
});

describe('workspace path resolution', () => {
  it('agentWorkspacePath reads agent_current_dir (never a leaf folder name)', async () => {
    const { calls, invoke } = recorder('/home/vincent/projects/chatbot/desktop-tauri');
    const path = await agentWorkspacePath(invoke);
    assert.equal(path, '/home/vincent/projects/chatbot/desktop-tauri');
    assert.deepEqual(calls, [{ command: 'agent_current_dir', args: {} }]);
  });

  it('openWorkspaceInEditor resolves then opens, in order', async () => {
    const { calls, invoke } = recorder('/abs/workspace');
    const result = await openWorkspaceInEditor(invoke);
    assert.equal(result, '/abs/workspace');
    assert.deepEqual(calls, [
      { command: 'agent_current_dir', args: {} },
      { command: 'agent_open_in_editor', args: { path: '/abs/workspace' } },
    ]);
  });

  it('propagates a current-dir failure without opening anything', async () => {
    const calls: Call[] = [];
    const failing = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
      calls.push({ command, args: args ?? {} });
      throw new Error('cwd unavailable');
    };
    let message = '';
    try {
      await openWorkspaceInEditor(failing);
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'cwd unavailable');
    assert.deepEqual(calls, [{ command: 'agent_current_dir', args: {} }]);
  });
});
