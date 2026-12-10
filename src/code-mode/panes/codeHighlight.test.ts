// Pure highlighting: hljs spans flattened to pane tokens, language
// resolution from extensions/names/paths, plain fallbacks, and the
// line/hunk distribution helpers the panes consume.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_HIGHLIGHT_CHARS, highlightByPath, highlightEditorLines, highlightHunkLines,
  highlightLine, highlightLines, highlightSource, languageFromPath,
  listHighlightLanguages, resolveLanguage, tokClassName,
} from './codeHighlight.ts';
import type { CodeToken } from './codeHighlight.ts';
import type { EditorLine } from './paneModel.ts';

function classOf(toks: CodeToken[], text: string): string | undefined {
  const tok = toks.find((t) => t.text === text);
  assert.ok(tok, `expected a token ${JSON.stringify(text)} in ${JSON.stringify(toks)}`);
  return tok?.c;
}

describe('language resolution', () => {
  it('maps file extensions (incl. tsx/rs/toml/sh) to hljs languages', () => {
    assert.equal(languageFromPath('src/App.tsx'), 'typescript');
    assert.equal(languageFromPath('a/b.rs'), 'rust');
    assert.equal(languageFromPath('main.py'), 'python');
    assert.equal(languageFromPath('data.json'), 'json');
    assert.equal(languageFromPath('x.css'), 'css');
    assert.equal(languageFromPath('README.md'), 'markdown');
    assert.equal(languageFromPath('config/default.yaml'), 'yaml');
    assert.equal(languageFromPath('patch.yml'), 'yaml');
    assert.equal(languageFromPath('Cargo.toml'), 'ini'); // no toml grammar; ini is closest
    assert.equal(languageFromPath('run.sh'), 'bash');
    assert.equal(languageFromPath('main.go'), 'go');
    assert.equal(languageFromPath('index.d.ts'), 'typescript');
    assert.equal(languageFromPath('page.html'), 'xml');
  });

  it('returns undefined for unknown, missing, or dotfile extensions', () => {
    assert.equal(languageFromPath('archive.tar.gz'), undefined);
    assert.equal(languageFromPath('Makefile'), undefined);
    assert.equal(languageFromPath('.gitignore'), undefined);
    assert.equal(languageFromPath('noext'), undefined);
  });

  it('resolves bare names, short aliases, and paths alike', () => {
    assert.equal(resolveLanguage('ts'), 'typescript');
    assert.equal(resolveLanguage('tsx'), 'typescript');
    assert.equal(resolveLanguage('typescript'), 'typescript');
    assert.equal(resolveLanguage('Py'), 'python');
    assert.equal(resolveLanguage('src/main.rs'), 'rust');
    assert.equal(resolveLanguage('  go  '), 'go');
    assert.equal(resolveLanguage('nope-language'), undefined);
    assert.equal(resolveLanguage(''), undefined);
  });

  it('registers the curated synchronous grammar set', () => {
    const langs = listHighlightLanguages();
    for (const expected of ['typescript', 'javascript', 'python', 'rust', 'go', 'json', 'css', 'markdown', 'yaml', 'ini', 'bash', 'xml']) {
      assert.ok(langs.includes(expected), `missing grammar ${expected}`);
    }
  });
});

describe('highlightSource token classes (UI-SPEC palette classes)', () => {
  it('TypeScript: keyword/type/string/number/comment', () => {
    const toks = highlightSource('const label: string = "hi"; // note\nlet n: number = 42;', 'ts');
    assert.equal(classOf(toks, 'const'), 'kw');
    assert.equal(classOf(toks, 'let'), 'kw');
    assert.equal(classOf(toks, 'string'), 'type');
    assert.equal(classOf(toks, 'number'), 'type');
    assert.equal(classOf(toks, '"hi"'), 'str');
    assert.equal(classOf(toks, '// note'), 'comment');
    assert.equal(classOf(toks, '42'), 'num');
  });

  it('Python: keyword/function/literal/string/number/comment', () => {
    const toks = highlightSource('def greet() -> None: # hi\n    return "yo" + 2.5', 'py');
    assert.equal(classOf(toks, 'def'), 'kw');
    assert.equal(classOf(toks, 'return'), 'kw');
    assert.equal(classOf(toks, 'greet'), 'fn');
    assert.equal(classOf(toks, 'None'), 'const');
    assert.equal(classOf(toks, '# hi'), 'comment');
    assert.equal(classOf(toks, '"yo"'), 'str');
    assert.equal(classOf(toks, '2.5'), 'num');
  });

  it('Rust: keyword/function/string/number/comment', () => {
    const toks = highlightSource('fn main() { let s = "hi"; let n = 7; } // done', 'rs');
    assert.equal(classOf(toks, 'fn'), 'kw');
    assert.equal(classOf(toks, 'let'), 'kw');
    assert.equal(classOf(toks, 'main'), 'fn');
    assert.equal(classOf(toks, '"hi"'), 'str');
    assert.equal(classOf(toks, '7'), 'num');
    assert.equal(classOf(toks, '// done'), 'comment');
  });

  it('CSS: selector type, property key, hex/number values, comment', () => {
    const toks = highlightSource('.card:hover { color: #fff; width: 10px; } /* note */', 'css');
    assert.equal(classOf(toks, '.card:hover'), 'type');
    assert.equal(classOf(toks, 'color'), 'key');
    assert.equal(classOf(toks, 'width'), 'key');
    assert.equal(classOf(toks, '#fff'), 'num');
    assert.equal(classOf(toks, '10px'), 'num');
    assert.equal(classOf(toks, '/* note */'), 'comment');
  });

  it('JSON/YAML/TOML(ini): keys, strings, numbers, comments', () => {
    const json = highlightSource('{"a": 1}', 'json');
    assert.equal(classOf(json, '"a"'), 'key');
    assert.equal(classOf(json, '1'), 'num');
    const yaml = highlightSource('key: "v" # c\nn: 42', 'app.yaml');
    assert.equal(classOf(yaml, 'key:'), 'key');
    assert.equal(classOf(yaml, '"v"'), 'str');
    assert.equal(classOf(yaml, '# c'), 'comment');
    assert.equal(classOf(yaml, '42'), 'num');
    const toml = highlightByPath('[server]\nport = 8080 # c', 'Cargo.toml');
    assert.equal(classOf(toml, '[server]'), 'type');
    assert.equal(classOf(toml, '8080'), 'num');
    assert.equal(classOf(toml, '# c'), 'comment');
  });

  it('decodes hljs HTML entities back to the source text', () => {
    const toks = highlightSource('const s = "<a & b>";', 'typescript');
    assert.equal(classOf(toks, '"<a & b>"'), 'str');
    assert.equal(toks.map((t) => t.text).join(''), 'const s = "<a & b>";');
  });
});

describe('fallbacks and empty input', () => {
  it('unknown language yields one plain token with the exact text', () => {
    assert.deepEqual(highlightSource('const x = 1;', 'nope-language'), [{ text: 'const x = 1;' }]);
    assert.deepEqual(highlightByPath('hello <world>', 'file.unknownext'), [{ text: 'hello <world>' }]);
  });

  it('empty input yields no tokens / one empty line', () => {
    assert.deepEqual(highlightSource('', 'ts'), []);
    assert.deepEqual(highlightLines('', 'ts'), [[]]);
    assert.deepEqual(highlightLine('', 'py'), []);
  });

  it('oversized input falls back to plain without highlighting', () => {
    const big = 'x'.repeat(MAX_HIGHLIGHT_CHARS + 1);
    const toks = highlightSource(big, 'python');
    assert.equal(toks.length, 1);
    assert.equal(toks[0]?.c, undefined);
    assert.equal(toks[0]?.text.length, MAX_HIGHLIGHT_CHARS + 1);
  });
});

describe('line distribution', () => {
  it('reproduces every source line exactly and colours multi-line comments', () => {
    const text = '/* a\nb */ const x = 1;\nlet s = "two\nlines";';
    const lines = highlightLines(text, 'ts');
    assert.equal(lines.length, 4);
    assert.deepEqual(
      lines.map((l) => l.map((t) => t.text).join('')),
      text.split('\n'),
    );
    assert.equal(classOf(lines[0] ?? [], '/* a'), 'comment');
    assert.equal(classOf(lines[1] ?? [], 'b */'), 'comment');
    assert.equal(classOf(lines[1] ?? [], 'const'), 'kw');
    assert.equal(classOf(lines[2] ?? [], '"two'), 'str');
  });

  it('honours the trailing-newline convention (no phantom last line)', () => {
    assert.deepEqual(highlightLines('one\ntwo\n', 'python').map((l) => l.map((t) => t.text).join('')), ['one', 'two']);
    assert.equal(highlightLines('a\n\nb', 'python').length, 3);
  });

  it('highlightLine colours a lone line (single-line constructs)', () => {
    const toks = highlightLine('return "x" # y', 'py');
    assert.equal(classOf(toks, 'return'), 'kw');
    assert.equal(classOf(toks, '"x"'), 'str');
    assert.equal(classOf(toks, '# y'), 'comment');
  });
});

describe('hunk + editor line helpers', () => {
  it('highlights add/del/ctx from their own side streams', () => {
    const toks = highlightHunkLines([
      { kind: 'ctx', text: 'def f():' },
      { kind: 'del', text: '    return "old"' },
      { kind: 'add', text: '    return "new" # c' },
    ], 'f.py');
    assert.equal(toks.length, 3);
    assert.equal(classOf(toks[0] ?? [], 'def'), 'kw');
    assert.equal(classOf(toks[1] ?? [], '"old"'), 'str');
    assert.equal(classOf(toks[2] ?? [], '"new"'), 'str');
    assert.equal(classOf(toks[2] ?? [], '# c'), 'comment');
  });

  it('a block comment opened by an added line colours the next added line', () => {
    const toks = highlightHunkLines([
      { kind: 'add', text: '/* start' },
      { kind: 'add', text: 'middle */ const x = 1;' },
    ], 'a.ts');
    assert.equal(classOf(toks[0] ?? [], '/* start'), 'comment');
    assert.equal(classOf(toks[1] ?? [], 'middle */'), 'comment');
    assert.equal(classOf(toks[1] ?? [], 'const'), 'kw');
  });

  it('highlightEditorLines replaces toks but preserves no/sign/kind', () => {
    const plain: EditorLine[] = [
      { no: 1, kind: 'ctx', sign: '', toks: [{ text: 'fn main() {' }] },
      { no: 2, kind: 'ctx', sign: '', toks: [{ text: '    let n = 7; // x' }] },
    ];
    const out = highlightEditorLines(plain, 'src/main.rs');
    assert.deepEqual(out.map((l) => [l.no, l.kind, l.sign]), [[1, 'ctx', ''], [2, 'ctx', '']]);
    assert.equal(classOf(out[0]?.toks ?? [], 'fn'), 'kw');
    assert.equal(classOf(out[1]?.toks ?? [], '7'), 'num');
    assert.equal(classOf(out[1]?.toks ?? [], '// x'), 'comment');
    // Input lines are not mutated.
    assert.deepEqual(plain[0]?.toks, [{ text: 'fn main() {' }]);
  });

  it('tokClassName maps classes to panes.css names', () => {
    assert.equal(tokClassName({ text: 'x', c: 'kw' }), 'rp-tok-kw');
    assert.equal(tokClassName({ text: 'x' }), undefined);
  });
});
