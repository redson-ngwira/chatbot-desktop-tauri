import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import cpp from 'highlight.js/lib/languages/cpp';
import dart from 'highlight.js/lib/languages/dart';
import elixir from 'highlight.js/lib/languages/elixir';
import go from 'highlight.js/lib/languages/go';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import markdown from 'highlight.js/lib/languages/markdown';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import ini from 'highlight.js/lib/languages/ini';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

/**
 * Read-only highlighted file viewer (rewrite slice: files).
 *
 * Highlighting mirrors the old `CodeViewer`: the `highlight.js/lib/core`
 * entry point with the same 18 language grammars registered explicitly
 * (below, once at module scope, guarded by `getLanguage` so a re-evaluated
 * module under HMR cannot double-register), and the same extension →
 * language map. Unknown extensions and highlight failures render plain
 * text. Highlighting runs over the whole document (not per line) so
 * multi-line tokens stay intact, which is why selection is driven from the
 * line-number column rather than per-line code rows.
 *
 * - Line numbers are clickable: clicking one selects that line
 *   (`onLineSelect` fires when supplied). They are removed from the tab
 *   order (`tabIndex={-1}`); the go-to-line form is the keyboard path.
 * - `initialLine` (1-based) selects the line and scrolls it into view
 *   when the viewer mounts / the line becomes valid for the content.
 * - The copy button writes the full content to the clipboard and reports
 *   the outcome in a `role="status"` line.
 *
 * No editor behaviour here: this slice is preview-only.
 */
export interface CodeViewerNextProps {
  path: string;
  content: string;
  /** 1-based line to select and scroll into view on mount. */
  initialLine?: number;
  /** Notified when a line is selected by clicking its number or the go-to form. */
  onLineSelect?: (line: number) => void;
}

const LANGUAGE_GRAMMARS: Array<[string, Parameters<typeof hljs.registerLanguage>[1]]> = [
  ['bash', bash],
  ['css', css],
  ['cpp', cpp],
  ['dart', dart],
  ['elixir', elixir],
  ['go', go],
  ['javascript', javascript],
  ['json', json],
  ['kotlin', kotlin],
  ['markdown', markdown],
  ['python', python],
  ['rust', rust],
  ['sql', sql],
  ['swift', swift],
  ['ini', ini],
  ['typescript', typescript],
  ['xml', xml],
  ['yaml', yaml],
];

for (const [name, grammar] of LANGUAGE_GRAMMARS) {
  if (!hljs.getLanguage(name)) hljs.registerLanguage(name, grammar);
}

const LANGUAGES: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  css: 'css',
  scss: 'css',
  json: 'json',
  html: 'xml',
  xml: 'xml',
  md: 'markdown',
  py: 'python',
  rs: 'rust',
  go: 'go',
  sh: 'bash',
  yml: 'yaml',
  yaml: 'yaml',
  ex: 'elixir',
  exs: 'elixir',
  cpp: 'cpp',
  hpp: 'cpp',
  c: 'cpp',
  h: 'cpp',
  dart: 'dart',
  kt: 'kotlin',
  kts: 'kotlin',
  sql: 'sql',
  swift: 'swift',
  toml: 'ini',
  ini: 'ini',
};

export default function CodeViewerNext({
  path,
  content,
  initialLine,
  onLineSelect,
}: CodeViewerNextProps) {
  const [goToLine, setGoToLine] = useState('');
  const [selectedLine, setSelectedLine] = useState<number>();
  const [copyState, setCopyState] = useState('');
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const lines = content.split('\n');
  const lineCount = lines.length;

  const html = useMemo(() => {
    const extension = path.split('.').pop()?.toLowerCase() ?? '';
    const language = LANGUAGES[extension];
    if (!language || !hljs.getLanguage(language)) return '';
    try {
      return hljs.highlight(content, { language }).value;
    } catch {
      return '';
    }
  }, [content, path]);

  const selectLine = useCallback(
    (line: number, scroll: boolean) => {
      setSelectedLine(line);
      onLineSelect?.(line);
      if (scroll) {
        lineRefs.current[line - 1]?.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
    },
    [onLineSelect],
  );

  // A new file starts with a clean go-to field and copy status (the pane
  // also keys this viewer by path, which remounts it outright).
  useEffect(() => {
    setGoToLine('');
    setCopyState('');
  }, [path]);

  useEffect(() => {
    if (
      !initialLine ||
      !Number.isInteger(initialLine) ||
      initialLine < 1 ||
      initialLine > lineCount
    ) {
      setSelectedLine(undefined);
      return;
    }
    setSelectedLine(initialLine);
    lineRefs.current[initialLine - 1]?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, [path, initialLine, lineCount]);

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(content);
      setCopyState('Copied file');
    } catch {
      setCopyState('Could not copy file');
    }
  }

  return (
    <div className="cn-code-viewer-shell">
      <div className="cn-code-viewer-controls">
        <form
          className="cn-code-viewer__goto"
          onSubmit={(event) => {
            event.preventDefault();
            const target = Number(goToLine);
            if (!Number.isInteger(target) || target < 1 || target > lineCount) return;
            selectLine(target, true);
          }}
        >
          <input
            type="number"
            className="cn-input cn-code-viewer__goto-input"
            aria-label="Go to line number"
            placeholder="Line"
            min={1}
            max={lineCount}
            value={goToLine}
            onChange={(event) => setGoToLine(event.target.value)}
          />
          <button
            type="submit"
            className="cn-btn cn-btn--ghost cn-btn--sm"
            disabled={!goToLine}
          >
            Go
          </button>
        </form>
        <button
          type="button"
          className="cn-btn cn-btn--ghost cn-btn--sm"
          onClick={() => void copy()}
        >
          Copy file
        </button>
        <span className="cn-code-viewer__copy-status" role="status">
          {copyState}
        </span>
      </div>
      <div className="cn-code-viewer" tabIndex={0} aria-label={`Preview ${path}`}>
        <div className="cn-code-line-numbers">
          {lines.map((_, index) => (
            <button
              key={index}
              type="button"
              ref={(element) => {
                lineRefs.current[index] = element;
              }}
              tabIndex={-1}
              className={
                selectedLine === index + 1
                  ? 'cn-code-line-number cn-code-line-number--current'
                  : 'cn-code-line-number'
              }
              aria-label={`Select line ${index + 1}`}
              aria-current={selectedLine === index + 1 ? 'true' : undefined}
              onClick={() => selectLine(index + 1, false)}
            >
              {index + 1}
            </button>
          ))}
        </div>
        <pre className="cn-code-source">
          {html ? (
            <code className="hljs" dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <code>{content}</code>
          )}
        </pre>
      </div>
    </div>
  );
}
