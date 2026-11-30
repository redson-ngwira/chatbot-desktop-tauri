export type MathNode = { op: string; value?: number; args?: MathNode[] };
const unary: Record<string, (x: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  abs: Math.abs,
  sqrt: Math.sqrt,
  log: Math.log,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  'unary+': (x) => x,
  'unary-': (x) => -x,
};
export function validMathTree(raw: unknown): raw is MathNode {
  let count = 0;
  function visit(value: unknown, depth: number): boolean {
    if (++count > 128 || depth > 16 || !value || typeof value !== 'object' || Array.isArray(value))
      return false;
    const node = value as MathNode;
    if (Object.keys(node).some((key) => !['op', 'value', 'args'].includes(key))) return false;
    if (
      typeof node.op !== 'string' ||
      (node.value !== undefined &&
        (typeof node.value !== 'number' ||
          !Number.isFinite(node.value) ||
          Math.abs(node.value) > 1e15))
    )
      return false;
    const arity = ['number', 'x', 'pi', 'e'].includes(node.op)
      ? 0
      : Object.hasOwn(unary, node.op)
        ? 1
        : ['+', '-', '*', '/', '^'].includes(node.op)
          ? 2
          : -1;
    return (
      arity >= 0 &&
      (node.args === undefined || Array.isArray(node.args)) &&
      (node.args?.length ?? 0) === arity &&
      (node.args ?? []).every((child) => visit(child, depth + 1))
    );
  }
  return visit(raw, 0);
}
export function evaluateMath(node: MathNode, x: number): number {
  if (node.op === 'number') return node.value ?? 0;
  if (node.op === 'x') return x;
  if (node.op === 'pi') return Math.PI;
  if (node.op === 'e') return Math.E;
  const a = evaluateMath(node.args![0], x);
  if (Object.hasOwn(unary, node.op)) return unary[node.op](a);
  const b = evaluateMath(node.args![1], x);
  switch (node.op) {
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '*':
      return a * b;
    case '/':
      return a / b;
    case '^':
      return Math.pow(a, b);
    default:
      return NaN;
  }
}
export function validBounds(bounds: number[]): boolean {
  return (
    bounds.length === 4 &&
    bounds.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e6) &&
    bounds[0] < bounds[2] &&
    bounds[3] < bounds[1] &&
    bounds[2] - bounds[0] >= 1e-5 &&
    bounds[1] - bounds[3] >= 1e-5
  );
}
