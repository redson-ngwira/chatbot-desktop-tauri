// Pure plan to-do parsing/editing for the plan document pane.
// Cursor plans carry a to-dos list the build updates live; here the
// source of truth is the saved markdown itself: a "To-dos" section
// (any heading mentioning todos) of task-list items, or a trailing
// task list at end of document. Statuses: `- [ ]` pending,
// `- [~]` in-progress (written by the host todo tool during build),
// `- [x]` completed. The pane renders the section as a checklist
// instead of plain markdown; editing still shows the raw markdown.

export type PlanTodoStatus = 'pending' | 'in-progress' | 'completed';

export interface PlanTodo {
  text: string;
  status: PlanTodoStatus;
  /** Index of the item line inside the markdown split by '\n'. */
  line: number;
}

export interface ParsedPlanTodos {
  todos: PlanTodo[];
  /** Markdown with the to-do section removed (for prose rendering). */
  body: string;
  /** Line index where the to-do section starts (insertion point). */
  sectionStart: number;
  /** Whether a to-do section exists in the document. */
  hasSection: boolean;
}

const HEADING = /^#{1,6}\s+.*\bto-?dos?\b.*$/i;
const ITEM = /^(\s*[-*]\s+)\[( |x|X|~)\]\s+(.+)$/;

function statusOf(mark: string): PlanTodoStatus {
  if (mark === 'x' || mark === 'X') return 'completed';
  if (mark === '~') return 'in-progress';
  return 'pending';
}

function markOf(status: PlanTodoStatus): string {
  if (status === 'completed') return 'x';
  if (status === 'in-progress') return '~';
  return ' ';
}

/** Locate the to-do section (heading section, else trailing task list). */
export function parsePlanTodos(markdown: string): ParsedPlanTodos {
  const lines = markdown.split('\n');
  let sectionStart = -1;
  let sectionEnd = lines.length;
  for (let i = 0; i < lines.length; i += 1) {
    if (HEADING.test(lines[i])) {
      sectionStart = i;
      sectionEnd = lines.length;
      for (let j = i + 1; j < lines.length; j += 1) {
        if (/^#{1,6}\s+/.test(lines[j])) { sectionEnd = j; break; }
      }
      break;
    }
  }
  if (sectionStart === -1) {
    // Trailing task list: last non-empty lines that are all items.
    let end = lines.length;
    while (end > 0 && lines[end - 1].trim() === '') end -= 1;
    let start = end;
    while (start > 0 && ITEM.test(lines[start - 1])) start -= 1;
    if (start < end) { sectionStart = start; sectionEnd = end; }
  }
  if (sectionStart === -1) {
    return { todos: [], body: markdown, sectionStart: lines.length, hasSection: false };
  }
  const todos: PlanTodo[] = [];
  for (let i = sectionStart; i < sectionEnd; i += 1) {
    const match = ITEM.exec(lines[i]);
    if (match) todos.push({ text: match[3].trim(), status: statusOf(match[2]), line: i });
  }
  const body = [...lines.slice(0, sectionStart), ...lines.slice(sectionEnd)]
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { todos, body, sectionStart, hasSection: true };
}

/** Rewrite one to-do's checkbox in the markdown (host todo tool). */
export function setTodoStatus(markdown: string, index: number, status: PlanTodoStatus): string {
  const { todos } = parsePlanTodos(markdown);
  const todo = todos[index];
  if (!todo) return markdown;
  const lines = markdown.split('\n');
  lines[todo.line] = lines[todo.line].replace(/\[( |x|X|~)\]/, `[${markOf(status)}]`);
  return lines.join('\n');
}

/** Append a pending to-do to the section (creating it at the end). */
export function appendTodo(markdown: string, text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return markdown;
  const lines = markdown.split('\n');
  const { sectionStart, hasSection } = parsePlanTodos(markdown);
  const item = `- [ ] ${trimmed}`;
  if (!hasSection) {
    const suffix = markdown.endsWith('\n') ? '' : '\n';
    return `${markdown}${suffix}\n## To-dos\n\n${item}\n`;
  }
  // Insert after the heading's blank line(s), before following prose:
  // simplest correct spot is right after the last existing item.
  const { todos, sectionStart: start } = parsePlanTodos(markdown);
  const insertAt = todos.length > 0 ? todos[todos.length - 1].line + 1 : start + 1;
  lines.splice(insertAt, 0, item);
  return lines.join('\n');
}
