// Real syntax highlighting for code surfaces (editor live files, diff
// hunks here; chat code blocks may consume the same module). Pure:
// source text + path/language in, React-safe tokens out (paneModel
// `Tok` shape; class `rp-tok-<c>` via tokClassName, styles in
// panes.css). Palette: docs/ui-references/cursor-user/UI-SPEC.md
// "Editor syntax (light)". highlight.js (already a dependency) grammars
// register synchronously from a curated set (same list as chat-ui's
// HighlightedCode) — no dynamic-import flash. Unknown languages,
// texts over MAX_HIGHLIGHT_CHARS, and grammar errors fall back plain.
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import dart from 'highlight.js/lib/languages/dart';
import elixir from 'highlight.js/lib/languages/elixir';
import go from 'highlight.js/lib/languages/go';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import latex from 'highlight.js/lib/languages/latex';
import lua from 'highlight.js/lib/languages/lua';
import markdown from 'highlight.js/lib/languages/markdown';
import php from 'highlight.js/lib/languages/php';
import python from 'highlight.js/lib/languages/python';
import r from 'highlight.js/lib/languages/r';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import type { EditorLine, Tok, TokCls } from './paneModel.ts';

export type CodeToken = Tok;
export type CodeTokenClass = TokCls;

/** Above this many chars, highlighting is skipped (plain tokens). */
export const MAX_HIGHLIGHT_CHARS = 100_000;

const GRAMMARS = {
  bash, cpp, csharp, css, dart, elixir, go, ini, java, javascript, json,
  kotlin, latex, lua, markdown, php, python, r, ruby, rust, sql, swift,
  typescript, xml, yaml,
};
for (const [name, grammar] of Object.entries(GRAMMARS)) {
  hljs.registerLanguage(name, grammar);
}

/** hljs language names with a synchronous grammar registered above. */
export function listHighlightLanguages(): string[] {
  return [...hljs.listLanguages()].sort();
}

const EXTENSION_TO_LANGUAGE: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  py: 'python', pyi: 'python',
  rs: 'rust', go: 'go', json: 'json', jsonc: 'json',
  css: 'css', scss: 'css',
  html: 'xml', htm: 'xml', xml: 'xml', svg: 'xml',
  yaml: 'yaml', yml: 'yaml',
  toml: 'ini', ini: 'ini', cfg: 'ini', conf: 'ini', properties: 'ini',
  md: 'markdown', markdown: 'markdown',
  sh: 'bash', bash: 'bash', zsh: 'bash',
  c: 'cpp', h: 'cpp', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp',
  java: 'java', cs: 'csharp', rb: 'ruby', php: 'php', sql: 'sql', lua: 'lua',
  swift: 'swift', kt: 'kotlin', kts: 'kotlin', dart: 'dart',
  ex: 'elixir', exs: 'elixir', tex: 'latex', r: 'r',
};

/** hljs language for a file path's extension, or undefined (plain). */
export function languageFromPath(path: string): string | undefined {
  const base = path.split(/[\\/]/).pop() ?? path;
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return undefined; // no extension, or a dotfile like .gitignore
  return EXTENSION_TO_LANGUAGE[base.slice(dot + 1).toLowerCase()];
}

/**
 * Normalise a bare language name ('ts', 'python', 'rust'), an hljs
 * alias, or a file path ('src/main.rs') to a registered hljs language.
 */
export function resolveLanguage(languageOrPath: string): string | undefined {
  const value = languageOrPath.trim().toLowerCase();
  if (!value) return undefined;
  const byExtension = EXTENSION_TO_LANGUAGE[value];
  if (byExtension) return byExtension;
  if (/[/.]/.test(value)) return languageFromPath(value);
  return hljs.getLanguage(value) ? value : undefined;
}

// hljs span class -> pane token class. Innermost mapped class wins;
// unmapped inner spans (string substitution, params, punctuation)
// fall through to the enclosing span's class.
const SPAN_CLASS_TO_TOK: Record<string, TokCls> = {
  'hljs-keyword': 'kw',
  'hljs-string': 'str', 'hljs-regexp': 'str',
  'hljs-number': 'num', 'hljs-symbol': 'num',
  'hljs-comment': 'comment', 'hljs-quote': 'comment',
  'hljs-literal': 'const',
  'hljs-type': 'type', 'hljs-built_in': 'type', 'hljs-name': 'type',
  'hljs-tag': 'type', 'hljs-section': 'type',
  'hljs-selector-class': 'type', 'hljs-selector-id': 'type',
  'hljs-selector-tag': 'type', 'hljs-selector-pseudo': 'type',
  'hljs-attr': 'key', 'hljs-attribute': 'key',
};

function tokClassForStack(stack: readonly (readonly string[])[]): TokCls | undefined {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const span = stack[i] ?? [];
    if (span.includes('hljs-title')) {
      return span.includes('class_') ? 'type' : 'fn';
    }
    for (const cls of span) {
      const mapped = SPAN_CLASS_TO_TOK[cls];
      if (mapped) return mapped;
    }
  }
  return undefined;
}

const NAMED_ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'" };

function decodeEntities(text: string): string {
  return text.replace(/&(#\d+|#x[\da-f]+|quot|amp|lt|gt|apos);/gi, (whole, body: string) => {
    const named = NAMED_ENTITIES[body.toLowerCase()];
    if (named !== undefined) return named;
    const hex = /^#x/i.test(body);
    const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
  });
}

// Flatten hljs HTML into tokens. hljs escapes code text (`&lt;` etc.),
// so a raw `<` only starts a span tag; spans nest on a stack.
function parseHighlightedHtml(html: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  const stack: string[][] = [];
  const pushText = (raw: string) => {
    if (!raw) return;
    const text = decodeEntities(raw);
    const c = tokClassForStack(stack);
    const last = tokens[tokens.length - 1];
    if (last && last.c === c) last.text += text;
    else tokens.push(c ? { text, c } : { text });
  };
  const chunkRe = /<[^>]+>|[^<]+/g;
  let match: RegExpExecArray | null;
  while ((match = chunkRe.exec(html)) !== null) {
    const chunk = match[0];
    if (!chunk.startsWith('<')) {
      pushText(chunk);
    } else if (/^<span[\s>]/.test(chunk)) {
      const classMatch = /class="([^"]*)"/.exec(chunk);
      stack.push(classMatch ? classMatch[1].split(/\s+/).filter(Boolean) : []);
    } else if (chunk.startsWith('</span')) {
      stack.pop();
    }
  }
  return tokens;
}

/**
 * Highlight a whole source text (multi-line constructs colour
 * correctly). `languageOrPath` may be an hljs name ('typescript'),
 * a short alias/extension ('ts', 'py'), or a file path ('a/b.rs').
 * Empty text yields []; unknown/oversized input yields one plain token.
 */
export function highlightSource(text: string, languageOrPath: string): CodeToken[] {
  if (text === '') return [];
  const language = resolveLanguage(languageOrPath);
  if (!language || text.length > MAX_HIGHLIGHT_CHARS) return [{ text }];
  try {
    const html = hljs.highlight(text, { language, ignoreIllegals: true }).value;
    return parseHighlightedHtml(html);
  } catch {
    return [{ text }];
  }
}

/** Highlight with the language taken from a file path's extension. */
export function highlightByPath(text: string, path: string): CodeToken[] {
  return highlightSource(text, path);
}

function tokenizeLines(texts: readonly string[], languageOrPath: string): CodeToken[][] {
  const out: CodeToken[][] = texts.map(() => []);
  const tokens = highlightSource(texts.join('\n'), languageOrPath);
  let lineIdx = 0;
  for (const tok of tokens) {
    const parts = tok.text.split('\n');
    parts.forEach((part, pi) => {
      if (pi > 0) lineIdx += 1;
      if (part === '') return;
      const target = out[lineIdx];
      if (!target) return;
      const last = target[target.length - 1];
      if (last && last.c === tok.c) last.text += part;
      else target.push(tok.c ? { text: part, c: tok.c } : { text: part });
    });
  }
  return out;
}

/** One token list per line; same splitting as textToEditorLines
 * (trailing newline adds no line; '' yields one empty line). */
export function highlightLines(text: string, languageOrPath: string): CodeToken[][] {
  if (text === '') return [[]];
  const raw = text.split('\n');
  if (raw[raw.length - 1] === '') raw.pop();
  return tokenizeLines(raw, languageOrPath);
}

/** Highlight one line alone (snippets). Multi-line constructs only
 * colour correctly via whole-text highlightSource/highlightLines. */
export function highlightLine(line: string, languageOrPath: string): CodeToken[] {
  return highlightLines(line, languageOrPath)[0] ?? [];
}

export interface HunkLineLike {
  kind: string;
  text: string;
}

/** Tokens aligned with `lines`. Deletions tokenise from the OLD side
 * (ctx+del joined), additions/context from the NEW side (ctx+add), so
 * multi-line constructs colour within their own stream. */
export function highlightHunkLines(
  lines: readonly HunkLineLike[], path: string,
): CodeToken[][] {
  if (lines.length === 0) return [];
  const out: CodeToken[][] = lines.map(() => []);
  const sides: { keep: (kind: string) => boolean; slot: (kind: string) => boolean }[] = [
    { keep: (k) => k !== 'add', slot: (k) => k === 'del' },
    { keep: (k) => k !== 'del', slot: (k) => k !== 'del' },
  ];
  for (const side of sides) {
    const idxs = lines.flatMap((l, i) => (side.keep(l.kind) ? [i] : []));
    const toks = tokenizeLines(idxs.map((i) => lines[i]?.text ?? ''), path);
    idxs.forEach((lineIdx, pos) => {
      if (side.slot(lines[lineIdx]?.kind ?? '')) out[lineIdx] = toks[pos] ?? [];
    });
  }
  return out;
}

/** Re-tokenise plain editor lines from joined text, preserving
 * no/sign/kind. Plain lines only: fixture lines would flatten. */
export function highlightEditorLines(lines: EditorLine[], path: string): EditorLine[] {
  const toks = tokenizeLines(
    lines.map((l) => l.toks.map((t) => t.text).join('')), path,
  );
  return lines.map((l, i) => ({ ...l, toks: toks[i] ?? [] }));
}

/** CSS class for a token in panes.css (`rp-tok-kw` etc.), if classed. */
export function tokClassName(tok: CodeToken): string | undefined {
  return tok.c ? `rp-tok-${tok.c}` : undefined;
}
