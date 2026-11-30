import ReactMarkdown, { type Options } from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import type { Root, RootContent } from 'mdast';

function limitMath() {
  return (tree: Root) => {
    function visit(node: Root | RootContent) {
      if ((node.type === 'math' || node.type === 'inlineMath') && node.value.length > 8192) {
        // Huge expressions stay readable without an expensive typesetting pass.
        node.data = {
          hName: 'code',
          hProperties: { className: ['math-source'] },
          hChildren: [{ type: 'text', value: node.value }],
        };
      }
      if ('children' in node) node.children.forEach((child) => visit(child as RootContent));
    }
    visit(tree);
  };
}

// This chunk (including fonts/styles) loads only for replies containing math.
export default function MathMarkdown(props: Options) {
  return (
    <ReactMarkdown
      {...props}
      remarkPlugins={[
        ...(props.remarkPlugins || []),
        [remarkMath, { singleDollarTextMath: false }],
        limitMath,
      ]}
      rehypePlugins={[
        [rehypeKatex, { trust: false, strict: 'ignore', maxExpand: 200, maxSize: 20 }],
      ]}
    />
  );
}
