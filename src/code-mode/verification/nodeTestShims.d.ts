// Minimal node typings for the verification fixture tests.
// This tree ships no @types/node (tsconfig types = ["vite/client"]);
// node:test + node:assert resolve, but node:fs/path/url do not.
// These declarations cover exactly the calls the tests make.

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: string): string;
  export function readdirSync(path: string): string[];
}

declare module 'node:path' {
  export function dirname(path: string): string;
  export function join(...paths: string[]): string;
}

declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
}
