// Named-workspace persistence helpers + picker path utilities.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  defaultParent, displayPath, parseNamedWorkspaces, serializeNamedWorkspaces, uniquePaths,
} from './repoPickerModel.ts';

describe('named workspaces', () => {
  it('round-trips and dedupes by name, dropping junk', () => {
    const list = [
      { name: 'Backend', roots: ['/home/vincent/projects/chatbot/backend'] },
      { name: 'Backend', roots: ['/dup'] },
      { name: ' ', roots: ['/x'] },
      { name: 'Broken', roots: 'nope' },
      { name: 'Empty', roots: [] },
      'junk',
    ] as unknown[];
    const parsed = parseNamedWorkspaces(JSON.stringify(list));
    assert.deepEqual(parsed, [{ name: 'Backend', roots: ['/home/vincent/projects/chatbot/backend'] }]);
    assert.deepEqual(parseNamedWorkspaces(serializeNamedWorkspaces(parsed)), parsed);
    assert.deepEqual(parseNamedWorkspaces(null), []);
    assert.deepEqual(parseNamedWorkspaces('{bad json'), []);
  });

  it('path helpers: unique, display, parent', () => {
    assert.deepEqual(uniquePaths(['/a', '/b'], ['/b', '/c']), ['/a', '/b', '/c']);
    assert.equal(displayPath('/home/vincent/projects/x'), '~/projects/x');
    assert.equal(displayPath('/tmp/x'), '/tmp/x');
    assert.equal(defaultParent('/home/vincent/projects/app'), '/home/vincent/projects');
    assert.equal(defaultParent('/app'), '/app');
    assert.equal(defaultParent(null), '');
  });
});
