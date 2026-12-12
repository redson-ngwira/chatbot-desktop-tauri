// Markdown subset for assistant messages (Cursor renders assistant
// prose with bold headings, bullet lists and inline code chips).
// Pure block/inline parsing, no dependencies (package.json has no
// markdown library — hand-rolled subset, escape-by-construction:
// the renderer emits React text nodes only, never innerHTML, so raw
// HTML in model output stays inert text).
// Blocks: headings (#..######), paragraphs, bullet/numbered lists,
// fenced code (with language), blockquotes, horizontal rules, tables.
// Inline: **bold**, *italic* / _italic_, ~~strike~~, `code`,
// [link](url), ![image](src). Unmatched markers stay literal.

export interface MdListItem {
  text: string;
  /** Task-list state from `- [ ]` / `- [~]` / `- [x]` items. */
  task?: 'pending' | 'in-progress' | 'done';
}

export type MdBlock =
  | { type: 'p'; text: string }
  | { type: 'h'; text: string; level: number }
  | { type: 'ul'; items: MdListItem[] }
  | { type: 'ol'; items: string[] }
  | { type: 'code'; text: string; lang?: string }
  | { type: 'quote'; text: string }
  | { type: 'hr' }
  | { type: 'table'; head: string[]; rows: string[][] };

export interface MdInline {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  link?: string;
  /** Image source when the span is `![alt](src)`; text is the alt. */
  image?: string;
}

/** Only web-safe schemes become hrefs; anything else renders as text. */
export function safeLinkHref(url: string): string | null {
  return /^(https?:\/\/|mailto:)/i.test(url) ? url : null;
}

/** Only http(s) images load; data:/javascript: etc. render as alt text. */
export function safeImageSrc(url: string): string | null {
  return /^https?:\/\//i.test(url) ? url : null;
}

export function parseInline(text: string): MdInline[] {
  const out: MdInline[] = [];
  const push = (chunk: string, marks: Partial<MdInline>) => {
    if (chunk !== '') out.push({ text: chunk, ...marks });
  };
  let i = 0;
  while (i < text.length) {
    if (text.startsWith('**', i)) {
      const end = text.indexOf('**', i + 2);
      if (end > i + 2) {
        push(text.slice(i + 2, end), { bold: true });
        i = end + 2;
        continue;
      }
    }
    if (text.startsWith('![', i)) {
      const labelEnd = text.indexOf('](', i + 2);
      const urlEnd = labelEnd > i + 2 ? text.indexOf(')', labelEnd + 2) : -1;
      if (labelEnd > i + 2 && urlEnd > labelEnd + 2) {
        push(text.slice(i + 2, labelEnd), { image: text.slice(labelEnd + 2, urlEnd) });
        i = urlEnd + 1;
        continue;
      }
    }
    if (text[i] === '[') {
      const labelEnd = text.indexOf('](', i + 1);
      const urlEnd = labelEnd > i + 1 ? text.indexOf(')', labelEnd + 2) : -1;
      if (labelEnd > i + 1 && urlEnd > labelEnd + 2) {
        push(text.slice(i + 1, labelEnd), { link: text.slice(labelEnd + 2, urlEnd) });
        i = urlEnd + 1;
        continue;
      }
    }
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      if (end > i + 1) {
        push(text.slice(i + 1, end), { code: true });
        i = end + 1;
        continue;
      }
    }
    if (text.startsWith('~~', i)) {
      const end = text.indexOf('~~', i + 2);
      if (end > i + 2) {
        push(text.slice(i + 2, end), { strike: true });
        i = end + 2;
        continue;
      }
    }
    if (text[i] === '*') {
      const end = text.indexOf('*', i + 1);
      if (end > i + 1) {
        push(text.slice(i + 1, end), { italic: true });
        i = end + 1;
        continue;
      }
    }
    if (text[i] === '_' && (i === 0 || !/[A-Za-z0-9]/.test(text[i - 1]))) {
      const end = text.indexOf('_', i + 1);
      if (end > i + 1) {
        push(text.slice(i + 1, end), { italic: true });
        i = end + 1;
        continue;
      }
    }
    // Plain run until the next marker.
    let j = i + 1;
    while (
      j < text.length && text[j] !== '`' && text[j] !== '[' && text[j] !== '*'
      && text[j] !== '_' && text[j] !== '~' && text[j] !== '!' && !text.startsWith('**', j)
    ) j += 1;
    push(text.slice(i, j), {});
    i = j;
  }
  return out;
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET = /^[-*•]\s+(.*)$/;
const NUMBERED = /^\d+[.)]\s+(.*)$/;
const HR = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;
const TABLE_SEP = /^\s*\|?[\s:|-]+\|?\s*$/;

function splitTableRow(line: string): string[] {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|')) row = row.slice(0, -1);
  return row.split('|').map((c) => c.trim());
}

export function parseMarkdown(text: string): MdBlock[] {
  const blocks: MdBlock[] = [];
  const lines = text.split('\n');
  let paragraph: string[] = [];
  let quoteLines: string[] = [];
  let codeLines: string[] | null = null;
  let codeLang: string | undefined;

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: 'p', text: paragraph.join(' ') });
      paragraph = [];
    }
  };
  const flushQuote = () => {
    if (quoteLines.length > 0) {
      blocks.push({ type: 'quote', text: quoteLines.join(' ') });
      quoteLines = [];
    }
  };
  const flushText = () => { flushParagraph(); flushQuote(); };

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    if (codeLines !== null) {
      if (line.trim().startsWith('```')) {
        blocks.push({ type: 'code', text: codeLines.join('\n'), ...(codeLang ? { lang: codeLang } : {}) });
        codeLines = null;
        codeLang = undefined;
      } else {
        codeLines.push(line);
      }
      continue;
    }
    if (line.trim().startsWith('```')) {
      flushText();
      const info = line.trim().slice(3).trim().split(/\s+/)[0];
      codeLang = info && info !== '' ? info : undefined;
      codeLines = [];
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flushText();
      blocks.push({ type: 'h', text: heading[2], level: heading[1].length });
      continue;
    }
    if (HR.test(line)) {
      flushText();
      blocks.push({ type: 'hr' });
      continue;
    }
    if (line.trim().startsWith('>')) {
      flushParagraph();
      quoteLines.push(line.trim().replace(/^>\s?/, ''));
      continue;
    }
    // Table: header row with pipes + separator row next.
    if (line.includes('|') && idx + 1 < lines.length && lines[idx + 1].includes('|') && TABLE_SEP.test(lines[idx + 1]) && lines[idx + 1].includes('-')) {
      flushText();
      const head = splitTableRow(line);
      const rows: string[][] = [];
      idx += 1; // consume separator
      while (idx + 1 < lines.length && lines[idx + 1].includes('|') && lines[idx + 1].trim() !== '') {
        idx += 1;
        rows.push(splitTableRow(lines[idx]));
      }
      blocks.push({ type: 'table', head, rows });
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet) {
      flushText();
      const task = /^\[( |x|X|~)\]\s+(.*)$/.exec(bullet[1]);
      const item: MdListItem = task
        ? {
          text: task[2],
          task: task[1] === 'x' || task[1] === 'X' ? 'done' : task[1] === '~' ? 'in-progress' : 'pending',
        }
        : { text: bullet[1] };
      const last = blocks[blocks.length - 1];
      if (last?.type === 'ul') last.items.push(item);
      else blocks.push({ type: 'ul', items: [item] });
      continue;
    }
    const numbered = NUMBERED.exec(line);
    if (numbered) {
      flushText();
      const last = blocks[blocks.length - 1];
      if (last?.type === 'ol') last.items.push(numbered[1]);
      else blocks.push({ type: 'ol', items: [numbered[1]] });
      continue;
    }
    if (line.trim() === '') {
      flushText();
      continue;
    }
    flushQuote();
    paragraph.push(line.trim());
  }
  flushText();
  if (codeLines !== null) blocks.push({ type: 'code', text: codeLines.join('\n'), ...(codeLang ? { lang: codeLang } : {}) });
  return blocks;
}
