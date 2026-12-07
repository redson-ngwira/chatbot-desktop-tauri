import {
  Children,
  createContext,
  isValidElement,
  lazy,
  memo,
  Suspense,
  useContext,
  useMemo,
  type ReactNode,
} from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Citation, Source } from '../../../shared/types';
import InlineImage from './InlineImage';
import HighlightedCode from '../HighlightedCode';
import MarkdownTable from './MarkdownTable';
import { prepareMarkdown } from './prepareMarkdown';
import { remarkCitations, validSources, safeSourceURL } from './citations';
import { openDetail } from '../details/store';
import SkillDraftCard from '../../skills/SkillDraftCard';
import MermaidDiagram from './MermaidDiagram';
const MathMarkdown = lazy(() => import('./MathMarkdown'));

function CodeBlock({ children, streaming }: { children?: ReactNode; streaming: boolean }) {
  const canReviewSkills = useContext(SkillReview);
  const child = Children.toArray(children)[0];
  if (!isValidElement<{ children?: ReactNode; className?: string }>(child))
    return <pre>{children}</pre>;
  const text = String(child.props.children ?? '').replace(/\n$/, '');
  const language = /language-([^\s]+)/.exec(child.props.className || '')?.[1] || '';
  if (language.toLowerCase() === 'chat-artifact')
    return (
      <div className="artifact-building" role="status">
        {streaming
          ? 'Preparing a downloadable file…'
          : 'File generation did not finish. Regenerate to try again.'}
      </div>
    );
  // Completed mermaid fences only (C-36): while streaming, the fence
  // falls through to highlighted source below.
  if (!streaming && ['mermaid', 'mmd'].includes(language.toLowerCase()))
    return <MermaidDiagram text={text} />;
  const frontMatter =
    canReviewSkills && !streaming && (language === 'markdown' || language === 'md')
      ? /^(?:\uFEFF)?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1]
      : undefined;
  const skillDraft =
    language === 'skill' ||
    (frontMatter && /^name\s*:/m.test(frontMatter) && /^description\s*:/m.test(frontMatter));
  return (
    <>
      <HighlightedCode
        text={text}
        language={language === 'skill' ? 'markdown' : language}
        streaming={streaming}
      />
      {skillDraft && canReviewSkills && !streaming && <SkillDraftCard markdown={text} />}
    </>
  );
}
const noSources: Source[] = [],
  noCitations: Citation[] = [];
const Streaming = createContext(false);
const EvidenceSources = createContext<Source[]>([]);
const ShowSourceDetails = createContext(true);
const SkillReview = createContext(false);
// Stable renderer identities preserve wrap/copy/scroll state across stream updates.
const components: Components = {
  pre: function RenderCode({ children }) {
    return <CodeBlock streaming={useContext(Streaming)}>{children}</CodeBlock>;
  },
  table: function RenderTable({ children }) {
    return <MarkdownTable streaming={useContext(Streaming)}>{children}</MarkdownTable>;
  },
  a: function SourceLink({ children, node: _node, ...props }) {
    const sources = validSources(useContext(EvidenceSources));
    const showSourceDetails = useContext(ShowSourceDetails);
    const source = sources.find((s) => safeSourceURL(s.url) === safeSourceURL(props.href ?? ''));
    return (
      <a
        {...props}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event) => {
          if (
            showSourceDetails &&
            source &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.altKey
          ) {
            event.preventDefault();
            openDetail({ kind: 'source', source, related: sources });
          }
        }}
      >
        {children}
      </a>
    );
  },
  img: ({ src, alt }) => <InlineImage src={typeof src === 'string' ? src : undefined} alt={alt} />,
};
export default memo(function MarkdownContent({
  content,
  streaming = false,
  sources = noSources,
  citations = noCitations,
  showSourceDetails = true,
  canReviewSkills = false,
  hideReferences = false,
}: {
  content: string;
  streaming?: boolean;
  sources?: Source[];
  citations?: Citation[];
  showSourceDetails?: boolean;
  canReviewSkills?: boolean;
  hideReferences?: boolean;
}) {
  const prepared = useMemo(
    () => prepareMarkdown(content, hideReferences),
    [content, hideReferences],
  );
  const plugins = useMemo(
    () =>
      [
        remarkGfm,
        [remarkCitations, { sources, citations, original: content, offset: prepared.offset }],
      ] as NonNullable<Parameters<typeof ReactMarkdown>[0]['remarkPlugins']>,
    [content, prepared, sources, citations],
  );
  const markdownProps = { remarkPlugins: plugins, components, children: prepared.text };
  const hasMath = /\$\$|^[ \t]{0,3}(?:`{3,}|~{3,})math\b/m.test(prepared.text);
  return (
    <div className={`markdown ${streaming ? 'is-streaming' : ''}`}>
      <EvidenceSources.Provider value={sources}>
        <ShowSourceDetails.Provider value={showSourceDetails}>
          <Streaming.Provider value={streaming}>
            <SkillReview.Provider value={canReviewSkills}>
              {hasMath ? (
                <Suspense fallback={<ReactMarkdown {...markdownProps} />}>
                  <MathMarkdown {...markdownProps} />
                </Suspense>
              ) : (
                <ReactMarkdown {...markdownProps} />
              )}
            </SkillReview.Provider>
          </Streaming.Provider>
        </ShowSourceDetails.Provider>
      </EvidenceSources.Provider>
    </div>
  );
});
