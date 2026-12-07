// Extensions port fixtures (B-U1): wrappers ride existing commands
// only; additive fields absent on the wire yield empty defaults,
// never fabricated catalogues; MCP calls ride the ticket path.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  codeMcpCatalogue,
  codeSkillsCatalogue,
  executeMcpTool,
  prepareMcpTool,
} from './extensions.ts';
import type {
  CheckpointResult,
  HookCheckpointResult,
  McpServerDescriptor,
  SkillSummary,
} from '../shapes/extensions.ts';

interface Call {
  command: string;
  args: Record<string, unknown>;
}

function recorder(result: unknown): {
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

const skill: SkillSummary = {
  name: 'review',
  description: 'Reviews code',
  path: '/p/.redchats/skills/review/SKILL.md',
  scope: 'project',
  policy: { allowImplicitInvocation: true, modelInvocable: true, userInvocable: true },
};

describe('extensions port (B-U1)', () => {
  it('skills catalogue rides code_project_context; absent fields default empty', async () => {
    const full = recorder({
      sources: [],
      notices: [],
      skills: [skill],
      retiredSkills: [{ name: 'old', path: '/p/old/SKILL.md', reason: 'removed' }],
    });
    const got = await codeSkillsCatalogue({ root: '/p' }, full.invoke);
    assert.deepEqual(full.calls, [{ command: 'code_project_context', args: { root: '/p' } }]);
    assert.equal(got.skills.length, 1);
    assert.equal(got.retiredSkills[0].reason, 'removed');

    const bare = recorder({ sources: [], notices: [] });
    const empty = await codeSkillsCatalogue({ root: '/p' }, bare.invoke);
    assert.deepEqual(empty, { skills: [], retiredSkills: [] });
  });

  it('MCP catalogue rides code_execution_capabilities; ticket path unchanged', async () => {
    const server: McpServerDescriptor = {
      id: 'docs',
      name: 'Docs',
      generation: 2,
      tools: [{
        qualifiedName: 'mcp__docs__echo',
        serverId: 'docs',
        tool: 'echo',
        description: 'echo',
        inputSchema: { type: 'object' },
        timeoutMs: 30000,
        generation: 2,
      }],
    };
    const caps = recorder({ mcpServers: [server] });
    const servers = await codeMcpCatalogue(caps.invoke);
    assert.equal(caps.calls[0].command, 'code_execution_capabilities');
    assert.equal(servers[0].tools[0].qualifiedName, 'mcp__docs__echo');

    const tickets = recorder(null);
    await prepareMcpTool({ id: 'c1', name: 'mcp__docs__echo', arguments: { text: 'x' } }, tickets.invoke);
    await executeMcpTool({ ticketId: 't1', decision: 'once' }, tickets.invoke);
    assert.deepEqual(tickets.calls.map((c) => c.command), ['code_prepare_tool', 'code_execute_tool']);
  });

  it('checkpoint wire union round-trips its three kinds', () => {
    const results: CheckpointResult[] = [
      { kind: 'continue' },
      { kind: 'block', reason: 'verbatim reason' },
      { kind: 'addContext', context: 'note' },
    ];
    for (const result of results) {
      const wire: HookCheckpointResult =
        result.kind === 'continue'
          ? { kind: 'continue' }
          : result.kind === 'block'
            ? { kind: 'block', reason: result.reason }
            : { kind: 'addContext', context: result.context };
      assert.equal(wire.kind, result.kind);
      if (result.kind === 'block') assert.equal(wire.reason, 'verbatim reason');
    }
  });
});
