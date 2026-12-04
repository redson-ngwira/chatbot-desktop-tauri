type SourceFileType = {
  label: string;
  mark: string;
  syntax: string;
  color: string;
};

const types = new Map<string, SourceFileType>();
function source(extensions: string, label: string, mark: string, syntax: string, color: string) {
  for (const extension of extensions.split(' ')) {
    types.set(extension, { label, mark, syntax, color });
  }
}

source('py', 'Python', 'Py', 'python', '#32699e');
source('go', 'Go', 'Go', 'go', '#087a8c');
source('rs', 'Rust', 'Rs', 'rust', '#a9482a');
source('js jsx', 'JavaScript', 'JS', 'javascript', '#866600');
source('ts tsx', 'TypeScript', 'TS', 'typescript', '#255aa6');
source('java', 'Java', 'Jv', 'java', '#a34730');
source('kt kts', 'Kotlin', 'Kt', 'kotlin', '#7044ae');
source('swift', 'Swift', 'Sw', 'swift', '#b34d26');
source('c h', 'C', 'C', 'cpp', '#3865a0');
source('cpp cc cxx hpp', 'C++', 'C++', 'cpp', '#3d51a4');
source('cs', 'C#', 'C#', 'csharp', '#673f91');
source('ex exs', 'Elixir', 'Ex', 'elixir', '#735187');
source('rb', 'Ruby', 'Rb', 'ruby', '#a03448');
source('php', 'PHP', 'PHP', 'php', '#585c96');
source('dart', 'Dart', 'Dt', 'dart', '#14738e');
source('lua', 'Lua', 'Lua', 'lua', '#585099');
source('r', 'R', 'R', 'r', '#395e9c');
source('sh bash', 'Shell', 'sh', 'bash', '#456b41');
source('sql', 'SQL', 'SQL', 'sql', '#886048');
source('css', 'CSS', 'CSS', 'css', '#5b469e');
source('html htm', 'HTML', '<>', 'xml', '#aa5135');
source('xml svg', 'XML', '</>', 'xml', '#8c5834');
source('json', 'JSON', '{}', 'json', '#69602b');
source('yaml yml', 'YAML', 'Yml', 'yaml', '#a24a65');
source('toml', 'TOML', 'Tml', 'ini', '#8c4c2d');
source('tex', 'LaTeX', 'TeX', 'latex', '#356e62');
source('zig', 'Zig', 'Zg', '', '#975c22');
source('gleam', 'Gleam', 'Gl', '', '#957381');
source('vue', 'Vue', 'Vue', 'xml', '#30785b');
source('svelte', 'Svelte', 'Sv', 'xml', '#a74028');

export function sourceFileType(name: string) {
  const filename = name.split(/[\\/]/).at(-1) ?? '';
  if (/^dockerfile(?:\.|$)/i.test(filename)) {
    return { label: 'Dockerfile', mark: 'Dk', syntax: 'dockerfile', color: '#255aa6' };
  }
  if (/^(?:GNUmakefile|[Mm]akefile)$/.test(filename)) {
    return { label: 'Makefile', mark: 'Mk', syntax: 'makefile', color: '#735187' };
  }
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return;
  const ext = filename.slice(dot + 1).toLowerCase();
  const known = types.get(ext);
  if (known) return known;
  const grammar = Object.hasOwn(sourceLanguages, ext) ? sourceLanguages[ext] : undefined;
  if (grammar) {
    return { label: grammar[0], mark: ext.slice(0, 3), syntax: grammar[1], color: '#625887' };
  }
}
import { sourceLanguages } from './sourceLanguages';
