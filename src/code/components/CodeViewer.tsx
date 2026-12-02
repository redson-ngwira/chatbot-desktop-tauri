import { useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('css', css);
hljs.registerLanguage('go', go);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('python', python);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('yaml', yaml);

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
};

export default function CodeViewer({ path, content }: { path: string; content: string }) {
  const [line, setLine] = useState('');
  const [selectedLine, setSelectedLine] = useState<number>();
  const [copyState, setCopyState] = useState('');
  const numbers = useRef<HTMLDivElement>(null);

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

  const lines = content.split('\n');
  async function copy() {
    try {
      await navigator.clipboard.writeText(content);
      setCopyState('Copied file');
    } catch {
      setCopyState('Could not copy file');
    }
  }

  return (
    <div className="code-viewer-shell">
      <div className="code-viewer-controls">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const target = Number(line);
            if (!Number.isInteger(target) || target < 1 || target > lines.length) return;
            setSelectedLine(target);
            numbers.current?.children[target - 1]?.scrollIntoView({
              block: 'center',
              inline: 'nearest',
            });
          }}
        >
          <input
            type="number"
            aria-label="Go to line number"
            placeholder="Line"
            min={1}
            max={lines.length}
            value={line}
            onChange={(event) => setLine(event.target.value)}
          />
          <button type="submit" disabled={!line}>
            Go
          </button>
        </form>
        <button type="button" onClick={() => void copy()}>
          Copy file
        </button>
        <span role="status">{copyState}</span>
      </div>
      <div className="code-viewer" tabIndex={0} aria-label={`Preview ${path}`}>
        <div className="code-line-numbers" aria-hidden="true" ref={numbers}>
          {lines.map((_, index) => (
            <span className={selectedLine === index + 1 ? 'is-current' : undefined} key={index}>
              {index + 1}
            </span>
          ))}
        </div>
        <pre className="code-source">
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
