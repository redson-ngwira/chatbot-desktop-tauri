// Minimal markdown for assistant messages (Cursor renders assistant
// prose with bold headings, bullet lists and inline code chips —
// screenshot 00_44_52). Pure block/inline parsing, no dependencies:
// headings (#), paragraphs, bullet/numbered lists, fenced code, and
// inline **bold** / `code` spans. Unmatched markers stay literal.

export type MdBlock =
  | { type: 'p'; text: string }
  | { type: 'h'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'code'; text: string };

export interface MdInline {
  text: string;
  bold?: boolean;
  code?: boolean;
  link?: string;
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
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      if (end > i + 1) {
        push(text.slice(i + 1, end), { code: true });
        i = end + 1;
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
    // Plain run until the next marker.
    let j = i + 1;
    while (j < text.length && text[j] !== '`' && text[j] !== '[' && !text.startsWith('**', j)) j += 1;
    push(text.slice(i, j), {});
    i = j;
  }
  return out;
}

const HEADING = /^(#{1,3})\s+(.*)$/;
const BULLET = /^[-*•]\s+(.*)$/;
const NUMBERED = /^\d+[.)]\s+(.*)$/;

export function parseMarkdown(text: string): MdBlock[] {
  const blocks: MdBlock[] = [];
  const lines = text.split('\n');
  let paragraph: string[] = [];
  let codeLines: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: 'p', text: paragraph.join(' ') });
      paragraph = [];
    }
  };

  for (const line of lines) {
    if (codeLines !== null) {
      if (line.trim().startsWith('```')) {
        blocks.push({ type: 'code', text: codeLines.join('\n') });
        codeLines = null;
      } else {
        codeLines.push(line);
      }
      continue;
    }
    if (line.trim().startsWith('```')) {
      flushParagraph();
      codeLines = [];
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flushParagraph();
      blocks.push({ type: 'h', text: heading[2] });
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet) {
      flushParagraph();
      const last = blocks[blocks.length - 1];
      if (last?.type === 'ul') last.items.push(bullet[1]);
      else blocks.push({ type: 'ul', items: [bullet[1]] });
      continue;
    }
    const numbered = NUMBERED.exec(line);
    if (numbered) {
      flushParagraph();
      const last = blocks[blocks.length - 1];
      if (last?.type === 'ol') last.items.push(numbered[1]);
      else blocks.push({ type: 'ol', items: [numbered[1]] });
      continue;
    }
    if (line.trim() === '') {
      flushParagraph();
      continue;
    }
    paragraph.push(line.trim());
  }
  flushParagraph();
  if (codeLines !== null) blocks.push({ type: 'code', text: codeLines.join('\n') });
  return blocks;
}
