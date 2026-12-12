import type { ComposerMode } from '../composer/composerLogic.ts';
import './markdown.css';

const NUMBERED_ANNOTATION = /^(\d+)\.\s*([a-zA-Z]+):\s*(.+)$/;
const SINGLE_ANNOTATION = /^([a-zA-Z][a-zA-Z0-9]*):\s*(.+)$/;
const KNOWN_TAGS = new Set([
  'div', 'select', 'button', 'input', 'a', 'span', 'section', 'header', 'form', 'p', 'h1', 'h2', 'h3',
]);

interface AnnotationLine { tag: string; rest: string }

/**
 * Browser-annotation user messages (screenshots 02_09_03+): numbered
 * `div: …` / `select: …` notes render as a compact list with element
 * chips instead of plain bubble text.
 */
function parseAnnotations(text: string): AnnotationLine[] | null {
  const lines = text.split('\n').filter((l) => l.trim() !== '');
  if (lines.length === 0) return null;
  const out: AnnotationLine[] = [];
  for (const line of lines) {
    const numbered = NUMBERED_ANNOTATION.exec(line.trim());
    if (numbered) {
      out.push({ tag: numbered[2], rest: numbered[3] });
      continue;
    }
    const single = SINGLE_ANNOTATION.exec(line.trim());
    if (lines.length === 1 && single && KNOWN_TAGS.has(single[1].toLowerCase())) {
      out.push({ tag: single[1], rest: single[2] });
      continue;
    }
    return null;
  }
  return out;
}

/** Display text without the trailing `[mode: x]` send directive
 * (prompt plumbing, never bubble content — Cursor pills are clean). */
function displayText(text: string): string {
  return text.replace(/\s*\[mode: [a-z-]+\]\s*$/, '');
}

export default function UserBubble({ text: rawText, mode: _mode }: { text: string; mode?: ComposerMode }) {
  const text = displayText(rawText);
  // Screenshot 01_15_55: a sent `/canvas …` message keeps an orange
  // `/canvas` prefix span; every other user text renders plain. The
  // sent mode renders as a composer chip, never as a label on the
  // bubble (Cursor user pills carry no mode text). `_mode` is accepted
  // for call-site compatibility and intentionally not rendered.
  const isCanvas = text.startsWith('/canvas ');
  const annotations = isCanvas ? null : parseAnnotations(text);
  return (
    <div className="cm-user-row">
      <div className="cm-user-bubble">
        {annotations ? (
          <ol className="cm-annot-list">
            {annotations.map((note, i) => (
              <li key={i}>
                <span className="cm-annot-glyph" aria-hidden="true">⌖</span>
                <span>
                  <span className="cm-annot-tag">{note.tag}:</span> {note.rest}
                </span>
              </li>
            ))}
          </ol>
        ) : isCanvas ? (
          <>
            <span className="cm-user-slash">/canvas</span>
            {text.slice('/canvas'.length)}
          </>
        ) : (
          text
        )}
      </div>
    </div>
  );
}
