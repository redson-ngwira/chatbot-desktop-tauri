// highlight.js pipeline for the read-only viewer (F-05; PLAN F7-T2:
// grammar registration extracted here). F-15 REJECTED server/native
// highlighting (syntect "Never"); this is the existing JS pipeline
// seam with a plain-text fallback over the shared size bound. The
// grammar set mirrors the shared chat renderer (chat-ui
// HighlightedCode) so a file reads the same way in both surfaces;
// registration is code-local (no chat-ui edits here, B-UI).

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

for (const [name, grammar] of Object.entries({
  javascript, typescript, python, go, rust, json, bash, css, xml, sql,
  yaml, java, cpp, csharp, dart, elixir, ini, kotlin, latex, lua, php,
  r, ruby, swift, markdown,
})) hljs.registerLanguage(name, grammar);

const EXT_TO_LANGUAGE: Readonly<Record<string, string>> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  py: 'python', pyw: 'python', go: 'go', rs: 'rust', json: 'json',
  jsonc: 'json', sh: 'bash', bash: 'bash', zsh: 'bash',
  css: 'css', scss: 'css', less: 'css',
  html: 'xml', htm: 'xml', svg: 'xml', xml: 'xml',
  sql: 'sql', yaml: 'yaml', yml: 'yaml',
  java: 'java', c: 'cpp', h: 'cpp', cc: 'cpp', cpp: 'cpp', hpp: 'cpp',
  cs: 'csharp', dart: 'dart', ex: 'elixir', exs: 'elixir',
  ini: 'ini', toml: 'ini', cfg: 'ini', kt: 'kotlin', kts: 'kotlin',
  tex: 'latex', lua: 'lua', php: 'php', r: 'r', rb: 'ruby',
  swift: 'swift', md: 'markdown', markdown: 'markdown',
};

const BASENAME_TO_LANGUAGE: Readonly<Record<string, string>> = {
  dockerfile: 'bash', makefile: 'bash', cmakelists: 'ini',
};

/** highlight.js language name for a project-relative path, if any. */
export function languageForPath(path: string): string | null {
  const base = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const lower = base.toLowerCase();
  const byName = BASENAME_TO_LANGUAGE[lower];
  if (byName !== undefined) return byName;
  const dot = lower.lastIndexOf('.');
  if (dot <= 0) return null;
  return EXT_TO_LANGUAGE[lower.slice(dot + 1)] ?? null;
}

/** Plain-fallback bound (viewer documents are already ≤64 KiB host-side). */
export const HIGHLIGHT_MAX_CHARS = 100_000;

/**
 * Highlight one text chunk; null = render plain (unknown language,
 * oversized, or highlighter failure — never a fake/broken view).
 */
export function highlightText(text: string, language: string | null): string | null {
  if (language === null || text.length > HIGHLIGHT_MAX_CHARS) return null;
  if (!hljs.getLanguage(language)) return null;
  try {
    return hljs.highlight(text, { language, ignoreIllegals: true }).value;
  } catch {
    return null;
  }
}
