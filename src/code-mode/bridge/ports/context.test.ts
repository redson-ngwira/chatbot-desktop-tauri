// settings context port: resolves the root, fetches its context,
// defaults absent additive slices to empty (never fabricated rows),
// and propagates host rejections.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fetchSettingsContext } from './context.ts';

interface Call {
  command: string;
  args: Record<string, unknown>;
}

function recorder(handler: (command: string) => unknown): {
  calls: Call[];
  invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
} {
  const calls: Call[] = [];
  const invoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args: args ?? {} });
    return handler(command) as T;
  };
  return { calls, invoke };
}

describe('fetchSettingsContext', () => {
  it('resolves agent_current_dir then fetches code_project_context at that root', async () => {
    const { calls, invoke } = recorder((command) =>
      command === 'agent_current_dir'
        ? '/work/project'
        : {
            sources: [{ path: '/work/project/AGENTS.md', text: '[Project instructions …]', truncated: false }],
            notices: ['skill refused: …'],
            skills: [{ name: 'demo-skill', description: 'Demo', path: '/work/project/.skills/demo', scope: 'project', policy: { allowImplicitInvocation: true, modelInvocable: true, userInvocable: true } }],
            mcpServers: [{ id: 'figma', name: 'figma', generation: null, tools: [] }],
          });
    const result = await fetchSettingsContext(invoke);
    assert.deepEqual(calls, [
      { command: 'agent_current_dir', args: {} },
      { command: 'code_project_context', args: { root: '/work/project' } },
    ]);
    assert.equal(result.root, '/work/project');
    assert.deepEqual(result.sources.map((s) => s.path), ['/work/project/AGENTS.md']);
    assert.deepEqual(result.notices, ['skill refused: …']);
    assert.deepEqual(result.skills.map((s) => s.name), ['demo-skill']);
    assert.deepEqual(result.mcpServers.map((s) => s.name), ['figma']);
  });

  it('defaults absent additive slices to empty arrays', async () => {
    const { invoke } = recorder((command) =>
      command === 'agent_current_dir' ? '/p' : { sources: [], notices: [] });
    const result = await fetchSettingsContext(invoke);
    assert.deepEqual(result, { root: '/p', sources: [], notices: [], skills: [], mcpServers: [] });
  });

  it('propagates host rejections unchanged', async () => {
    const failing = async <T>(_command: string, _args?: Record<string, unknown>): Promise<T> => {
      throw new Error('context host unavailable');
    };
    let message = '';
    try {
      await fetchSettingsContext(failing);
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'context host unavailable');
  });
});
