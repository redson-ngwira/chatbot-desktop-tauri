// Normalize explicit LaTeX delimiters without touching code or currency.
// Keep a position map so provider citations still refer to the original answer.
export function prepareMarkdown(content: string, hideReferences = false) {
  const edits: { start: number; end: number; value: string }[] = [];
  const protectedRanges: [number, number][] = [];
  const code = /(^[ \t]{0,3}(`{3,}|~{3,})[^\n]*\n)|(`+)/gm;
  let match: RegExpExecArray | null;
  while ((match = code.exec(content))) {
    const start = match.index;
    if (match[2]) {
      const fence = match[2];
      const closer = new RegExp(`^[ \\t]{0,3}${fence[0]}{${fence.length},}[ \\t]*(?:\\n|$)`, 'gm');
      closer.lastIndex = code.lastIndex;
      const end = closer.exec(content);
      code.lastIndex = end ? closer.lastIndex : content.length;
    } else {
      const ticks = match[3];
      // Inline code closes only at a run with the same number of backticks.
      const runs = /`+/g;
      runs.lastIndex = code.lastIndex;
      let close: RegExpExecArray | null;
      while ((close = runs.exec(content))) {
        if (close[0].length === ticks.length) {
          code.lastIndex = runs.lastIndex;
          break;
        }
      }
    }
    protectedRanges.push([start, code.lastIndex]);
  }
  if (hideReferences) {
    const references =
      /<reference_file[ \t]+name="[^"\r\n]*"\s*>[\s\S]*?(?:<\/reference_file\s*>|$)/gi;
    while ((match = references.exec(content))) {
      const start = match.index;
      if (!protectedRanges.some(([a, b]) => start >= a && start < b)) {
        edits.push({ start, end: references.lastIndex, value: '' });
        protectedRanges.push([start, references.lastIndex]);
      }
    }
    protectedRanges.sort(([a], [b]) => a - b);
  }
  const markers = /\\[([\])]/g;
  let rangeIndex = 0;
  const missingClosers = new Set<string>();
  while ((match = markers.exec(content))) {
    const start = match.index;
    while (protectedRanges[rangeIndex]?.[1] <= start) rangeIndex++;
    const range = protectedRanges[rangeIndex];
    if (range && start >= range[0] && start < range[1]) continue;
    // Escaped backslashes must stay literal.
    let backslashes = 0;
    for (let i = start - 1; i >= 0 && content[i] === '\\'; i--) backslashes++;
    if (backslashes % 2 || (match[0] !== '\\(' && match[0] !== '\\[')) continue;
    const display = match[0] === '\\[';
    if (missingClosers.has(match[0])) continue;
    const end = content.indexOf(display ? '\\]' : '\\)', markers.lastIndex);
    if (end < 0) {
      missingClosers.add(match[0]);
      continue;
    }
    if (range && range[0] < end) continue;
    const body = content.slice(markers.lastIndex, end);
    if (!body.trim() || (!display && body.includes('\n')) || body.includes('$$')) {
      markers.lastIndex = end + 2;
      continue;
    }
    edits.push({ start, end: start + 2, value: display ? '\n$$\n' : '$$' });
    edits.push({ start: end, end: end + 2, value: display ? '\n$$\n' : '$$' });
    markers.lastIndex = end + 2;
  }
  // Models commonly emit $x^2$ as inline math. Normalize only expressions
  // with mathematical syntax or a compact symbol, leaving prices and prose
  // alone. The same protected ranges keep code examples untouched.
  const inlineMath = /(?<![\\$])\$(?!\$)([^\n$]{1,2048})\$(?!\$)/g;
  while ((match = inlineMath.exec(content))) {
    const start = match.index;
    const end = inlineMath.lastIndex;
    const body = match[1];
    if (body.trim() !== body) continue;
    if (
      !/[\\^_=+<>]/.test(body) &&
      !/^[A-Za-z\u0370-\u03ff](?:[A-Za-z\u0370-\u03ff0-9]*)$/.test(body)
    )
      continue;
    if (protectedRanges.some(([a, b]) => start < b && end > a)) continue;
    if (edits.some((edit) => edit.start >= start && edit.start < end)) continue;
    edits.push({ start, end: start + 1, value: '$$' });
    edits.push({ start: end - 1, end, value: '$$' });
  }
  edits.sort((a, b) => a.start - b.start);
  let text = '',
    cursor = 0;
  for (const edit of edits) {
    text += content.slice(cursor, edit.start) + edit.value;
    cursor = edit.end;
  }
  text += content.slice(cursor);
  function offset(original: number) {
    let shift = 0;
    for (const edit of edits) {
      if (original < edit.start) break;
      if (original < edit.end) return edit.start + shift;
      shift += edit.value.length - (edit.end - edit.start);
    }
    return original + shift;
  }
  return { text, offset };
}
