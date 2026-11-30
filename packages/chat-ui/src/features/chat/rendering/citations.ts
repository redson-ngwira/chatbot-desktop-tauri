import type { Root, RootContent, Parent, Link } from 'mdast';
import type { Citation, Source } from '../../../shared/types';

export function safeSourceURL(value: string): string | undefined {
  try {
    const url = new URL(value);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password)
      return url.href;
  } catch {
    /* Invalid provider URL stays out of the UI. */
  }
}
export function validSources(sources: Source[] = []) {
  const seen = new Set<string>();
  return sources
    .flatMap((source) => {
      const url = safeSourceURL(source.url);
      if (!url || seen.has(url)) return [];
      seen.add(url);
      return [{ ...source, url, title: source.title || new URL(url).hostname }];
    })
    .slice(0, 40);
}

// Place range citations beside their containing prose block. Never infer ranges
// from a source list, and never insert badges into executable or mathematical code.
export function remarkCitations(options: {
  sources: Source[];
  citations: Citation[];
  original: string;
  offset: (index: number) => number;
}) {
  const sources = validSources(options.sources);
  const numbered = new Map(sources.map((s, i) => [s.url, { ...s, number: i + 1 }]));
  return (tree: Root) => {
    const blocks: Parent[] = [];
    function walk(node: Root | RootContent) {
      if (node.type === 'code' || node.type === 'math' || node.type === 'inlineMath') return;
      if (node.type === 'paragraph' || node.type === 'tableCell') blocks.push(node);
      if ('children' in node) node.children.forEach((child) => walk(child as RootContent));
    }
    walk(tree);
    const linked = new Map<Parent, Set<string>>();
    function links(node: Parent): Set<string> {
      const urls = new Set<string>();
      function visit(child: RootContent) {
        if (child.type === 'link') {
          const url = safeSourceURL(child.url);
          if (url) urls.add(url);
        }
        if ('children' in child) child.children.forEach((c) => visit(c as RootContent));
      }
      node.children.forEach((child) => visit(child as RootContent));
      return urls;
    }
    for (const citation of options.citations.slice(0, 100)) {
      const { startIndex: start, endIndex: end } = citation;
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end <= start ||
        end > options.original.length
      )
        continue;
      const url = safeSourceURL(citation.url);
      const source = url && numbered.get(url);
      if (!source) continue;
      const mappedStart = options.offset(start),
        mappedEnd = options.offset(end);
      const block = blocks.find(
        (b) =>
          b.position &&
          mappedStart >= (b.position.start.offset ?? Infinity) &&
          mappedEnd <= (b.position.end.offset ?? -1),
      );
      if (!block) continue;
      const urls = linked.get(block) || links(block);
      linked.set(block, urls);
      if (urls.has(source.url)) continue;
      urls.add(source.url);
      const badge: Link = {
        type: 'link',
        url: source.url,
        title: source.title,
        children: [{ type: 'text', value: String(source.number) }],
        data: {
          hProperties: {
            className: ['citation-link'],
            'aria-label': `Source ${source.number}: ${source.title}`,
          },
        },
      };
      block.children.push(badge);
    }
  };
}
