import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, WrapText } from 'lucide-react';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import xml from 'highlight.js/lib/languages/xml';
import sql from 'highlight.js/lib/languages/sql';
import yaml from 'highlight.js/lib/languages/yaml';
import java from 'highlight.js/lib/languages/java';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import dart from 'highlight.js/lib/languages/dart';
import elixir from 'highlight.js/lib/languages/elixir';
import ini from 'highlight.js/lib/languages/ini';
import kotlin from 'highlight.js/lib/languages/kotlin';
import latex from 'highlight.js/lib/languages/latex';
import lua from 'highlight.js/lib/languages/lua';
import php from 'highlight.js/lib/languages/php';
import r from 'highlight.js/lib/languages/r';
import ruby from 'highlight.js/lib/languages/ruby';
import swift from 'highlight.js/lib/languages/swift';
import markdown from 'highlight.js/lib/languages/markdown';
import { downloadText } from '../../shared/lib/api';
import SourceDocument, { type SourceSuggestion } from '../files/SourceDocument';
for (const [name, grammar] of Object.entries({
  javascript,
  typescript,
  python,
  go,
  rust,
  json,
  bash,
  css,
  xml,
  sql,
  yaml,
  java,
  cpp,
  csharp,
  dart,
  elixir,
  ini,
  kotlin,
  latex,
  lua,
  php,
  r,
  ruby,
  swift,
  markdown,
}))
  hljs.registerLanguage(name, grammar);
const aliases: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  html: 'xml',
  svg: 'xml',
  yml: 'yaml',
  rs: 'rust',
  c: 'cpp',
  h: 'cpp',
  cs: 'csharp',
  ex: 'elixir',
  exs: 'elixir',
  kt: 'kotlin',
  rb: 'ruby',
  tex: 'latex',
  toml: 'ini',
  md: 'markdown',
};
const extensions: Record<string, string> = {
  javascript: 'js',
  typescript: 'ts',
  python: 'py',
  bash: 'sh',
  xml: 'html',
  yaml: 'yml',
  rust: 'rs',
  markdown: 'md',
  cpp: 'cpp',
};
export default function HighlightedCode({
  text,
  language,
  streaming = false,
  filePreview = false,
  filename,
  onSuggest,
}: {
  text: string;
  language: string;
  streaming?: boolean;
  filePreview?: boolean;
  filename?: string;
  onSuggest?: (suggestion: SourceSuggestion) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [wrap, setWrap] = useState(false);
  const [extended, setExtended] = useState<typeof hljs | null>(null);
  const lang = aliases[language.toLowerCase()] || language.toLowerCase();
  useEffect(() => {
    if (!lang || streaming || extended || hljs.getLanguage(lang)) return;
    let mounted = true;
    void import('highlight.js')
      .then(({ default: library }) => {
        if (mounted) setExtended(library);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [lang, streaming, extended]);
  const html = useMemo(() => {
    const highlighter = hljs.getLanguage(lang) ? hljs : extended;
    if (streaming || text.length > 100000 || !highlighter?.getLanguage(lang)) return null;
    try {
      return highlighter.highlight(text, { language: lang, ignoreIllegals: true }).value;
    } catch {
      return null;
    }
  }, [text, lang, streaming, extended]);
  if (filePreview) {
    return (
      <SourceDocument
        text={text}
        highlighted={html}
        filename={filename}
        language={lang}
        onSuggest={onSuggest}
      />
    );
  }
  return (
    <div className="code-block">
      <div className="code-toolbar">
        <span>
          {language || 'Plain text'}
          {streaming && ' · Receiving code…'}
        </span>
        <div className="code-controls">
          <button
            type="button"
            className="icon-button"
            aria-label="Wrap code"
            title="Wrap code"
            aria-pressed={wrap}
            onClick={() => setWrap((value) => !value)}
          >
            <WrapText size={14} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Download code"
            title="Download code"
            disabled={streaming}
            onClick={async () => {
              try {
                await downloadText(
                  `snippet.${extensions[lang] || (/^[a-z0-9]+$/.test(lang) ? lang : 'txt')}`,
                  text,
                  'text/plain',
                );
                setError('');
              } catch {
                setError('Couldn’t download the code. Try copying it instead.');
              }
            }}
          >
            <Download size={14} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={copied ? 'Code copied' : 'Copy code'}
            disabled={streaming}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
                setError('');
                setTimeout(() => setCopied(false), 1800);
              } catch {
                setError('Select code to copy');
              }
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      {error && (
        <small className="code-action-error" role="status">
          {error}
        </small>
      )}
      <pre
        className={wrap ? 'code-wrap' : ''}
        tabIndex={0}
        aria-label={`${language || 'Plain text'} code`}
      >
        {html === null ? (
          <code>{text}</code>
        ) : (
          <code className={`hljs language-${lang}`} dangerouslySetInnerHTML={{ __html: html }} />
        )}
      </pre>
    </div>
  );
}
