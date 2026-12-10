// Minimal ambient types for the beside-module `node --test` suites.
// `@types/node` is not installed in this repo and `package.json` /
// `tsconfig.json` are outside the bridge folder's write scope, so
// the suites declare just the surface they use. Runtime resolution
// is Node's real builtin modules; this file is type-only.

declare module 'node:assert/strict' {
  interface Assert {
    (value: unknown, message?: string): void;
    ok(value: unknown, message?: string): void;
    equal(actual: unknown, expected: unknown, message?: string): void;
    notEqual(actual: unknown, expected: unknown, message?: string): void;
    deepEqual(actual: unknown, expected: unknown, message?: string): void;
    doesNotThrow(fn: () => unknown, message?: string): void;
    throws(fn: () => unknown, expected?: RegExp, message?: string): void;
    match(value: string, regexp: RegExp, message?: string): void;
  }
  const assert: Assert;
  export default assert;
}

declare module 'node:test' {
  export function describe(name: string, fn: () => void | Promise<void>): void;
  export function it(name: string, fn: () => void | Promise<void>): void;
}
