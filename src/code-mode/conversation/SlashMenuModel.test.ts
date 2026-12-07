// C-31 slash model: registry-only entries with descriptions,
// first-token binding, filter/args phases, atomic token +
// revalidation, no-arg dispatch decision, zero dead entries.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  filterSlashCommands, insertSlashCommand, selectSlashCommand,
  slashCommandsFromSeam, slashPhaseAt,
} from './SlashMenuModel.ts';

const seam = [
  { id: 'cmd.compact', name: 'compact', description: 'Compact the context', handlerKind: 'session' },
  { name: 'review', description: 'Open review changes', argsSchema: { type: 'object' }, handlerKind: 'ui' },
  { name: 'continue', description: 'Continue current task' },
];
const commands = slashCommandsFromSeam(seam);

describe('slashCommandsFromSeam (S2-17 registry consumption)', () => {
  it('normalises array/seam-object shapes; ids derive from names', () => {
    assert.equal(commands.length, 3);
    assert.equal(commands[1].id, 'review');
    assert.equal(slashCommandsFromSeam({ commands: seam }).length, 3);
    assert.equal(slashCommandsFromSeam({ list: () => seam }).length, 3);
  });

  it('landed argumentShape alias also marks an args command', () => {
    const [cmd] = slashCommandsFromSeam([
      { id: 'x', name: 'ask', description: 'Ask', argumentShape: { required: true } },
    ]);
    assert.ok(cmd !== undefined && cmd.argsSchema !== undefined);
  });

  it('zero registered commands = empty registry (no menu ever)', () => {
    assert.deepEqual(slashCommandsFromSeam(undefined), []);
    assert.deepEqual(slashCommandsFromSeam([]), []);
    assert.equal(slashPhaseAt('/', 1, []).phase, 'closed');
  });

  it('malformed and duplicate names are refused at the seam', () => {
    const bad = slashCommandsFromSeam([
      { name: 'has space', description: 'x' },
      { name: 'ok', description: 'first' },
      { name: 'ok', description: 'duplicate' },
    ]);
    assert.deepEqual(bad.map((c) => c.description), ['first']);
  });
});

describe('slashPhaseAt + filter (C-31)', () => {
  it('first-token / opens filtering; typing filters by name/description', () => {
    const phase = slashPhaseAt('/co', 3, commands);
    assert.equal(phase.phase, 'filter');
    if (phase.phase === 'filter') {
      assert.deepEqual(phase.items.map((c) => c.name), ['compact', 'continue']);
      assert.deepEqual(phase.range, { start: 0, end: 3 });
    }
    assert.deepEqual(filterSlashCommands(commands, 'review').map((c) => c.name), ['review']);
  });

  it('mid-text slash and unregistered names are closed (no dead entries)', () => {
    assert.equal(slashPhaseAt('hello /co', 9, commands).phase, 'closed');
    const unregistered = slashPhaseAt('/nope', 5, commands);
    // Filtering over an unregistered partial shows zero items → the
    // menu renders nothing; the phase never invents an entry.
    assert.equal(unregistered.phase, 'filter');
    if (unregistered.phase === 'filter') assert.equal(unregistered.items.length, 0);
  });

  it('registered args command + space enters the argument phase', () => {
    const phase = slashPhaseAt('/review src/', 12, commands);
    assert.equal(phase.phase, 'args');
    if (phase.phase === 'args') {
      assert.equal(phase.command.name, 'review');
      assert.deepEqual(phase.range, { start: 0, end: 7 });
    }
    // No-arg command with trailing text is not an args phase.
    assert.equal(slashPhaseAt('/compact now', 12, commands).phase, 'closed');
  });
});

describe('selection: atomic token, args phase, no-arg dispatch', () => {
  it('args command leaves atomic /name token + caret in argument phase', () => {
    const review = commands.find((c) => c.name === 'review')!;
    const inserted = insertSlashCommand('/rev', { start: 0, end: 4 }, review);
    assert.deepEqual(inserted, { text: '/review ', caret: 8 });
  });

  it('stale ranges are revalidated and refused', () => {
    const review = commands.find((c) => c.name === 'review')!;
    assert.equal(insertSlashCommand('plain text', { start: 0, end: 4 }, review), null);
    assert.equal(insertSlashCommand('/rev', { start: 2, end: 4 }, review), null);
  });

  it('no-arg selection dispatches as typed /name text', () => {
    const compact = commands.find((c) => c.name === 'compact')!;
    const decision = selectSlashCommand('/com', { start: 0, end: 4 }, compact);
    assert.deepEqual(decision, {
      kind: 'dispatch-no-arg', command: compact, text: '/compact',
    });
    const review = commands.find((c) => c.name === 'review')!;
    assert.equal(selectSlashCommand('/rev', { start: 0, end: 4 }, review)?.kind,
      'insert-token');
  });
});
