// Workspace store: resolution order (code_root wins over the cwd
// fallback), selection/pick/forget transitions, and subscriber
// notification, over a fake invoker.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import {
  configureWorkspaceAccount, forgetWorkspaceProject, getWorkspaceRoot,
  getWorkspaceState, loadRememberedProjects, pickWorkspaceFolder,
  resetWorkspaceRootForTest, resolveWorkspaceRoot, selectWorkspaceProject,
  setWorkspaceRoot, subscribeWorkspaceRoot, workspaceLeaf,
} from './workspaceRoot.ts';
import { createTauriDataSource } from './tauriDataSource.ts';

interface Call { command: string; args?: Record<string, unknown> }

function fakeInvoke(calls: Call[], opts: {
  rememberedRoot?: string | null;
  cwd?: string;
  picked?: { path: string; name: string } | null;
  projects?: Array<{ path: string; name: string }>;
  failCwd?: boolean;
} = {}): BridgeInvoke {
  const projects = [...(opts.projects ?? [])];
  return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    switch (command) {
      case 'code_root': return (opts.rememberedRoot ?? null) as T;
      case 'agent_current_dir':
        if (opts.failCwd) throw new Error('cwd unavailable');
        return (opts.cwd ?? '/tmp/cwd-proj') as T;
      case 'code_open_folder': return (opts.picked ?? null) as T;
      case 'code_projects': return projects as T;
      case 'code_reopen_project': {
        const root = String(args?.root ?? '');
        const info = { path: root, name: workspaceLeaf(root) };
        const idx = projects.findIndex((p) => p.path === root);
        if (idx >= 0) projects.splice(idx, 1);
        projects.unshift(info);
        return info as T;
      }
      case 'code_forget_project': {
        const root = String(args?.root ?? '');
        const idx = projects.findIndex((p) => p.path === root);
        if (idx >= 0) projects.splice(idx, 1);
        return projects.map((p) => ({ ...p })) as T;
      }
      default: throw new Error(`unexpected command ${command}`);
    }
  };
}

function leafOf(p: string): string { return workspaceLeaf(p); }

describe('workspaceLeaf', () => {
  it('takes the last path segment and tolerates trailing slashes', () => {
    assert.equal(leafOf('/home/vincent/projects/chatbot/desktop-tauri'), 'desktop-tauri');
    assert.equal(leafOf('/tmp/proj/'), 'proj');
    assert.equal(leafOf('C:\\work\\repo\\'), 'repo');
  });
});

describe('resolveWorkspaceRoot order', () => {
  it('prefers the remembered code_root over the cwd fallback', async () => {
    resetWorkspaceRootForTest();
    configureWorkspaceAccount('acct-1');
    const calls: Call[] = [];
    const root = await resolveWorkspaceRoot(
      fakeInvoke(calls, { rememberedRoot: '/tmp/remembered', cwd: '/tmp/cwd-proj' }),
    );
    assert.equal(root, '/tmp/remembered');
    assert.deepEqual(calls.map((c) => c.command), ['code_root']);
    assert.deepEqual(calls[0]?.args, { account: 'acct-1' });
    // Cached: a second resolve makes no host call.
    assert.equal(await resolveWorkspaceRoot(fakeInvoke(calls)), '/tmp/remembered');
    assert.equal(calls.length, 1);
  });

  it('falls back to agent_current_dir when code_root is null', async () => {
    resetWorkspaceRootForTest();
    configureWorkspaceAccount('acct-1');
    const calls: Call[] = [];
    const root = await resolveWorkspaceRoot(
      fakeInvoke(calls, { rememberedRoot: null, cwd: '/tmp/cwd-proj' }),
    );
    assert.equal(root, '/tmp/cwd-proj');
    assert.deepEqual(calls.map((c) => c.command), ['code_root', 'agent_current_dir']);
  });

  it('skips code_root without an account (cwd only)', async () => {
    resetWorkspaceRootForTest();
    const calls: Call[] = [];
    const root = await resolveWorkspaceRoot(fakeInvoke(calls, { cwd: '/tmp/cwd-proj' }));
    assert.equal(root, '/tmp/cwd-proj');
    assert.deepEqual(calls.map((c) => c.command), ['agent_current_dir']);
  });

  it('does not cache a failed lookup (next resolve retries)', async () => {
    resetWorkspaceRootForTest();
    const calls: Call[] = [];
    let message = '';
    try {
      await resolveWorkspaceRoot(fakeInvoke(calls, { failCwd: true }));
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'cwd unavailable');
    assert.equal(await resolveWorkspaceRoot(fakeInvoke(calls, { cwd: '/tmp/ok' })), '/tmp/ok');
    assert.equal(calls.filter((c) => c.command === 'agent_current_dir').length, 2);
  });

  it('changing the configured account drops the cached root', async () => {
    resetWorkspaceRootForTest();
    configureWorkspaceAccount('acct-1');
    const calls: Call[] = [];
    await resolveWorkspaceRoot(fakeInvoke(calls, { rememberedRoot: '/tmp/first' }));
    assert.equal(getWorkspaceRoot(), '/tmp/first');
    configureWorkspaceAccount('acct-2');
    assert.equal(getWorkspaceRoot(), null);
    const root = await resolveWorkspaceRoot(fakeInvoke(calls, { rememberedRoot: '/tmp/second' }));
    assert.equal(root, '/tmp/second');
  });
});

describe('pick / select / forget transitions', () => {
  it('a cancelled picker is a no-op (null, root untouched)', async () => {
    resetWorkspaceRootForTest();
    configureWorkspaceAccount('acct-1');
    setWorkspaceRoot('/tmp/current');
    const calls: Call[] = [];
    const picked = await pickWorkspaceFolder(fakeInvoke(calls, { picked: null }));
    assert.equal(picked, null);
    assert.equal(getWorkspaceRoot(), '/tmp/current');
    assert.deepEqual(getWorkspaceState().projects, []);
  });

  it('a successful pick sets the root and fronts the project list', async () => {
    resetWorkspaceRootForTest();
    configureWorkspaceAccount('acct-1');
    const calls: Call[] = [];
    const picked = await pickWorkspaceFolder(
      fakeInvoke(calls, { picked: { path: '/work/new-proj', name: 'new-proj' } }),
    );
    assert.deepEqual(picked, { path: '/work/new-proj', name: 'new-proj' });
    assert.equal(getWorkspaceRoot(), '/work/new-proj');
    assert.equal(getWorkspaceState().leaf, 'new-proj');
    assert.deepEqual(getWorkspaceState().projects, [{ path: '/work/new-proj', name: 'new-proj' }]);
    // Resolution now serves the pick without any host call.
    assert.equal(await resolveWorkspaceRoot(fakeInvoke(calls)), '/work/new-proj');
    assert.equal(calls.filter((c) => c.command === 'agent_current_dir').length, 0);
  });

  it('select reopens the project host-side and makes it current', async () => {
    resetWorkspaceRootForTest();
    configureWorkspaceAccount('acct-1');
    const calls: Call[] = [];
    const invoke = fakeInvoke(calls, {
      projects: [{ path: '/work/a', name: 'a' }, { path: '/work/b', name: 'b' }],
    });
    await loadRememberedProjects(invoke);
    const info = await selectWorkspaceProject({ path: '/work/b', name: 'b' }, invoke);
    assert.deepEqual(info, { path: '/work/b', name: 'b' });
    assert.equal(getWorkspaceRoot(), '/work/b');
    assert.deepEqual(getWorkspaceState().projects.map((p) => p.path), ['/work/b', '/work/a']);
    assert.deepEqual(calls.at(-1), {
      command: 'code_reopen_project', args: { account: 'acct-1', root: '/work/b' },
    });
  });

  it('forgetting the current project falls to the next remembered root', async () => {
    resetWorkspaceRootForTest();
    configureWorkspaceAccount('acct-1');
    const calls: Call[] = [];
    const invoke = fakeInvoke(calls, {
      projects: [{ path: '/work/a', name: 'a' }, { path: '/work/b', name: 'b' }],
    });
    await loadRememberedProjects(invoke);
    await selectWorkspaceProject({ path: '/work/a', name: 'a' }, invoke);
    const remaining = await forgetWorkspaceProject({ path: '/work/a', name: 'a' }, invoke);
    assert.deepEqual(remaining.map((p) => p.path), ['/work/b']);
    assert.equal(getWorkspaceRoot(), '/work/b');
    assert.deepEqual(calls.at(-1), {
      command: 'code_forget_project', args: { account: 'acct-1', root: '/work/a' },
    });
  });

  it('forgetting a non-current project keeps the current root', async () => {
    resetWorkspaceRootForTest();
    configureWorkspaceAccount('acct-1');
    const calls: Call[] = [];
    const invoke = fakeInvoke(calls, {
      projects: [{ path: '/work/a', name: 'a' }, { path: '/work/b', name: 'b' }],
    });
    await loadRememberedProjects(invoke);
    setWorkspaceRoot('/work/a');
    await forgetWorkspaceProject({ path: '/work/b', name: 'b' }, invoke);
    assert.equal(getWorkspaceRoot(), '/work/a');
    assert.deepEqual(getWorkspaceState().projects.map((p) => p.path), ['/work/a']);
  });

  it('data source folder/cwd follow the store (picked root wins over cwd)', async () => {
    resetWorkspaceRootForTest();
    const calls: Call[] = [];
    const invoke: BridgeInvoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
      calls.push({ command, args });
      switch (command) {
        case 'agent_list_sessions': return [] as T;
        case 'agent_models': return [] as T;
        case 'agent_current_dir': return '/tmp/cwd-proj' as T;
        case 'agent_session_messages': return [] as T;
        case 'agent_send_message': return { status: 'completed' } as T;
        default: throw new Error(`unexpected command ${command}`);
      }
    };
    const source = createTauriDataSource({ invoke, listen: async () => () => undefined });
    await source.ready();
    assert.equal(source.folderName(), 'cwd-proj'); // cwd fallback leaf
    assert.equal(source.workspacePath(), '/tmp/cwd-proj');
    setWorkspaceRoot('/work/picked-proj'); // what picker/select writes
    assert.equal(source.folderName(), 'picked-proj');
    assert.equal(source.workspacePath(), '/work/picked-proj');
    source.send('s1', 'hello picked');
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    assert.deepEqual(calls.find((c) => c.command === 'agent_send_message')?.args,
      { sessionId: 's1', text: 'hello picked', cwd: '/work/picked-proj' });
    source.dispose();
  });

  it('setWorkspaceRoot notifies subscribers exactly on change', () => {
    resetWorkspaceRootForTest();
    let fired = 0;
    const unsubscribe = subscribeWorkspaceRoot(() => { fired += 1; });
    setWorkspaceRoot('/tmp/one');
    setWorkspaceRoot('/tmp/one'); // same value: no notify
    setWorkspaceRoot('/tmp/two');
    assert.equal(fired, 2);
    unsubscribe();
    setWorkspaceRoot('/tmp/three');
    assert.equal(fired, 2);
    assert.equal(getWorkspaceRoot(), '/tmp/three');
  });
});
