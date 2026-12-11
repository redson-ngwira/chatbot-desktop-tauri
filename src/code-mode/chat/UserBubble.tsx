import { MousePointerClick } from 'lucide-react';
import type { ComposerMode } from '../composer/composerLogic.ts';
import './markdown.css';

const MODE_LABELS: Record<ComposerMode, string> = { code: 'Agent', ask: 'Ask', plan: 'Plan', debug: 'Debug', multitask: 'Multitask' };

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

export default function UserBubble({ text, mode }: { text: string; mode?: ComposerMode }) {
  // Screenshot 01_15_55: a sent `/canvas …` message keeps an orange
  // `/canvas` prefix span; every other user text renders plain.
  const isCanvas = text.startsWith('/canvas ');
  const annotations = isCanvas ? null : parseAnnotations(text);
  return (
    <div className="cm-user-row">
      <div className="cm-user-bubble">
        {mode && MODE_LABELS[mode] ? <span className="cm-sent-mode">{MODE_LABELS[mode]}</span> : null}
        {annotations ? (
          <ol className="cm-annot-list">
            {annotations.map((note, i) => (
              <li key={i}>
                <MousePointerClick size={12} className="cm-annot-icon" aria-hidden="true" />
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
