// Split-pane layout tree for the chat column (screenshots 01_03_56+:
// Split Right / Split Down grids of independent agent panes). Pure
// tree ops so the layout math is node-testable without a DOM.

export interface SplitLeaf {
  type: 'leaf';
  id: string;
  sessionId: string | null;
}

export interface SplitGroup {
  type: 'group';
  dir: 'row' | 'col';
  children: SplitTree[];
}

export type SplitTree = SplitLeaf | SplitGroup;

export function makeLeaf(id: string, sessionId: string | null): SplitLeaf {
  return { type: 'leaf', id, sessionId };
}

export function leaves(tree: SplitTree): SplitLeaf[] {
  if (tree.type === 'leaf') return [tree];
  return tree.children.flatMap((child) => leaves(child));
}

export function findLeaf(tree: SplitTree, id: string): SplitLeaf | null {
  return leaves(tree).find((leaf) => leaf.id === id) ?? null;
}

/** Map every leaf through `fn`, preserving group structure. */
export function mapLeaves(
  tree: SplitTree,
  fn: (leaf: SplitLeaf) => SplitLeaf,
): SplitTree {
  if (tree.type === 'leaf') return fn(tree);
  return { ...tree, children: tree.children.map((c) => mapLeaves(c, fn)) };
}

export function setLeafSession(
  tree: SplitTree,
  leafId: string,
  sessionId: string | null,
): SplitTree {
  return mapLeaves(tree, (leaf) =>
    leaf.id === leafId ? { ...leaf, sessionId } : leaf);
}

function splitInto(
  node: SplitTree,
  id: string,
  dir: 'row' | 'col',
  newLeaf: SplitLeaf,
): SplitTree | null {
  if (node.type === 'leaf') {
    return node.id === id
      ? { type: 'group', dir, children: [node, newLeaf] }
      : null;
  }
  const children: SplitTree[] = [];
  let changed = false;
  for (const child of node.children) {
    const replaced = splitInto(child, id, dir, newLeaf);
    if (replaced) {
      changed = true;
      // Flatten same-direction groups so rows/cols stay one level deep.
      if (replaced.type === 'group' && replaced.dir === node.dir) {
        children.push(...replaced.children);
      } else {
        children.push(replaced);
      }
    } else {
      children.push(child);
    }
  }
  return changed ? { ...node, children } : null;
}

/**
 * Split the leaf `id` in `dir`, inserting `newLeaf` after it.
 * Returns the original tree unchanged when the leaf is not found.
 */
export function splitLeaf(
  tree: SplitTree,
  id: string,
  dir: 'row' | 'col',
  newLeaf: SplitLeaf,
): SplitTree {
  return splitInto(tree, id, dir, newLeaf) ?? tree;
}

function closeFrom(node: SplitTree, id: string): SplitTree | null {
  if (node.type === 'leaf') return node.id === id ? null : node;
  const children = node.children
    .map((child) => closeFrom(child, id))
    .filter((child): child is SplitTree => child !== null);
  if (children.length === 0) return null;
  if (children.length === 1) return children[0];
  // Flatten same-direction groups left behind by the removal.
  const flat = children.flatMap((child) =>
    child.type === 'group' && child.dir === node.dir ? child.children : [child]);
  return { ...node, children: flat };
}

/** Remove a leaf, collapsing single-child groups. Null when empty. */
export function closeLeaf(tree: SplitTree, id: string): SplitTree | null {
  return closeFrom(tree, id);
}
