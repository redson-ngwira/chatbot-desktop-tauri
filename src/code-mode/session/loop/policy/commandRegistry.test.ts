// Command registry fixtures (S2-17, C-31): register/enumerate/
// duplicate-refusal table, the C-31 initial real set, token +
// argument-phase parsing, and filter behaviour.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  commandTokenOf, createCommandRegistry, createDefaultCommandRegistry,
  filterCommands, parseCommandText,
} from './commandRegistry.ts';

describe('initial C-31 set', () => {
  it('registers compact / continue-current-task / open-review-changes, no-arg', () => {
    const registry = createDefaultCommandRegistry();
    assert.equal(registry.size, 3);
    assert.deepEqual(registry.list().map((c) => [c.id, c.name, c.token, c.handlerKind]), [
      ['compact', 'compact', '/compact', 'session'],
      ['continue-current-task', 'continue-current-task', '/continue-current-task', 'ui'],
      ['open-review-changes', 'open-review-changes', '/open-review-changes', 'ui'],
    ]);
    for (const command of registry.list()) {
      assert.ok(command.description.length > 0);
      assert.equal(command.argsSchema, undefined);
    }
    assert.equal(registry.getByToken('/Compact')?.id, 'compact');
    assert.equal(registry.get('nope'), undefined);
  });

  it('zero registered commands enumerates empty (no menu, never dead entries)', () => {
    const registry = createCommandRegistry();
    assert.equal(registry.size, 0);
    assert.deepEqual(registry.list(), []);
    assert.deepEqual(registry.filter(''), []);
  });
});

describe('registration refusals', () => {
  it('refuses duplicate id and duplicate name (slash/case variants)', () => {
    const registry = createDefaultCommandRegistry();
    const dupId = registry.register({ id: 'compact', name: 'other', description: 'x', handlerKind: 'ui' });
    assert.equal(dupId.ok, false);
    assert.ok(/Duplicate command id/.test(!dupId.ok ? dupId.reason : ''));
    const dupName = registry.register({ id: 'compact-2', name: '/Compact', description: 'x', handlerKind: 'ui' });
    assert.equal(dupName.ok, false);
    assert.ok(/Duplicate command name/.test(!dupName.ok ? dupName.reason : ''));
    assert.equal(registry.size, 3);
  });

  it('refuses invalid id/name/description/handler kind', () => {
    const registry = createCommandRegistry();
    const bad: Parameters<typeof registry.register>[0][] = [
      { id: 'has space', name: 'ok', description: 'x', handlerKind: 'ui' },
      { id: 'ok', name: 'two words', description: 'x', handlerKind: 'ui' },
      { id: 'ok', name: '/btw/../x', description: 'x', handlerKind: 'ui' },
      { id: 'ok', name: 'ok', description: '  ', handlerKind: 'ui' },
      { id: 'ok', name: 'ok', description: 'x', handlerKind: 'bogus' as never },
    ];
    for (const def of bad) assert.equal(registry.register(def).ok, false);
    assert.equal(registry.size, 0);
  });

  it('normalises argumentShape alias into argsSchema and unregisters', () => {
    const registry = createCommandRegistry();
    const registered = registry.register({
      id: 'rename', name: 'Rename', description: 'Rename the task', handlerKind: 'session',
      argumentShape: { required: true, placeholder: 'new title' },
    });
    assert.equal(registered.ok, true);
    if (!registered.ok) return;
    assert.equal(registered.command.token, '/rename');
    assert.deepEqual(registered.command.argsSchema, { required: true, placeholder: 'new title' });
    assert.deepEqual(registered.command.argumentShape, registered.command.argsSchema);
    assert.equal(registry.unregister('rename'), true);
    assert.equal(registry.unregister('rename'), false);
    assert.equal(registry.getByName('rename'), undefined);
  });
});

describe('token / argument-phase parse (C-31)', () => {
  const registry = createCommandRegistry([
    { id: 'compact', name: 'compact', description: 'Summarize', handlerKind: 'session' },
    {
      id: 'rename', name: 'rename', description: 'Rename task', handlerKind: 'session',
      argsSchema: { required: true, placeholder: 'title' },
    },
    { id: 'note', name: 'note', description: 'Add a note', handlerKind: 'host', argsSchema: { placeholder: 'text' } },
  ]);
  const commands = registry.list();

  it('plain and unknown slash text never parse as registered commands', () => {
    assert.deepEqual(parseCommandText('hello world', commands), { kind: 'plain', text: 'hello world' });
    assert.equal(parseCommandText('mid /compact text', commands).kind, 'plain');
    const unknown = parseCommandText('/frobnicate now', commands);
    assert.equal(unknown.kind, 'unknown');
    if (unknown.kind === 'unknown') assert.equal(unknown.token, '/frobnicate');
    assert.equal(commandTokenOf('hello'), null);
    assert.equal(commandTokenOf('/compact'), '/compact');
    assert.equal(commandTokenOf(' /rename x'), '/rename');
  });

  it('no-arg command is dispatch-ready with phase none', () => {
    const parsed = parseCommandText('/compact', commands);
    assert.equal(parsed.kind, 'command');
    if (parsed.kind !== 'command') return;
    assert.equal(parsed.command.id, 'compact');
    assert.equal(parsed.argsPhase, 'none');
    assert.equal(parsed.requiresArgs, false);
    assert.equal(parsed.argsText, '');
  });

  it('args command: awaiting-args then args phase; required flag honoured', () => {
    const awaiting = parseCommandText('/rename', commands);
    assert.equal(awaiting.kind, 'command');
    if (awaiting.kind !== 'command') return;
    assert.equal(awaiting.argsPhase, 'awaiting-args');
    assert.equal(awaiting.requiresArgs, true);

    const withArgs = parseCommandText('/rename  My New Title ', commands);
    assert.equal(withArgs.kind, 'command');
    if (withArgs.kind !== 'command') return;
    assert.equal(withArgs.argsPhase, 'args');
    assert.equal(withArgs.argsText, 'My New Title');
    assert.equal(withArgs.requiresArgs, false);
    assert.equal(withArgs.token, '/rename');

    // Optional-args command: awaiting phase but not required.
    const note = parseCommandText('/note', commands);
    assert.equal(note.kind, 'command');
    if (note.kind !== 'command') return;
    assert.equal(note.argsPhase, 'awaiting-args');
    assert.equal(note.requiresArgs, false);
  });

  it('registry-bound parse and filter agree with the pure helpers', () => {
    assert.equal(registry.parse('/rename x').kind, 'command');
    assert.deepEqual(registry.filter('summ').map((c) => c.id), ['compact']);
    assert.deepEqual(filterCommands(commands, '/ren').map((c) => c.id), ['rename']);
    assert.deepEqual(filterCommands(commands, '').map((c) => c.id), ['compact', 'rename', 'note']);
    assert.deepEqual(filterCommands(commands, 'zzz'), []);
  });
});
