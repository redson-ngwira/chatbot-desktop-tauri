// Plan to-do section parsing/editing (planTodos.ts).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { appendTodo, parsePlanTodos, setTodoStatus } from './planTodos.ts';

const DOC = [
  '# Plan: Ship it',
  '',
  'Body text.',
  '',
  '## To-dos',
  '',
  '- [ ] Scaffold project',
  '- [~] Wire CLI',
  '- [x] Write README',
  '',
  '## Notes',
  '',
  'Trailing prose stays.',
].join('\n');

describe('parsePlanTodos', () => {
  it('extracts the To-dos section with statuses and strips it from the body', () => {
    const parsed = parsePlanTodos(DOC);
    assert.deepEqual(parsed.todos.map((t) => [t.text, t.status]), [
      ['Scaffold project', 'pending'],
      ['Wire CLI', 'in-progress'],
      ['Write README', 'completed'],
    ]);
    assert.ok(parsed.body.includes('Body text.'));
    assert.ok(parsed.body.includes('Trailing prose stays.'));
    assert.ok(!parsed.body.includes('Scaffold project'));
    assert.equal(parsed.hasSection, true);
  });

  it('falls back to a trailing task list and reports absence cleanly', () => {
    const trailing = parsePlanTodos('# Plan: X\n\n- [ ] one\n- [ ] two\n');
    assert.deepEqual(trailing.todos.map((t) => t.text), ['one', 'two']);
    const none = parsePlanTodos('# Plan: X\n\nJust prose.\n');
    assert.deepEqual(none.todos, []);
    assert.equal(none.hasSection, false);
    assert.equal(none.body, '# Plan: X\n\nJust prose.\n');
  });
});

describe('setTodoStatus / appendTodo', () => {
  it('rewrites exactly one checkbox', () => {
    const next = setTodoStatus(DOC, 0, 'in-progress');
    assert.deepEqual(parsePlanTodos(next).todos.map((t) => t.status),
      ['in-progress', 'in-progress', 'completed']);
    assert.equal(setTodoStatus(DOC, 99, 'completed'), DOC);
  });

  it('appends into the section and creates the section when missing', () => {
    const withSection = appendTodo(DOC, 'Add tests');
    assert.deepEqual(parsePlanTodos(withSection).todos.map((t) => t.text),
      ['Scaffold project', 'Wire CLI', 'Write README', 'Add tests']);
    const created = appendTodo('# Plan: X\n\nBody.\n', 'First step');
    assert.deepEqual(parsePlanTodos(created).todos.map((t) => t.text), ['First step']);
    assert.equal(appendTodo(DOC, '  '), DOC);
  });
});
