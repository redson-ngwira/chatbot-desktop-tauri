import { Component, Suspense, lazy, type ReactNode } from 'react';
import MarkdownContent from '../rendering/MarkdownContent';
import { parsePresentation } from '../../../shared/lib/presentation';
import './presentation.css';
import './rich-widgets.css';
import './discovery.css';
import './answer-layout.css';
import { InteractionProvider } from './InteractionContext';
import type { Source } from '../../../shared/types';

const OpenUIResponse = lazy(() => import('./OpenUIResponse'));
class VisualBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
export default function VisualResponse({
  value,
  savePath,
  readOnly,
  sources,
}: {
  value: unknown;
  savePath?: string;
  readOnly?: boolean;
  sources?: Source[];
}) {
  const view = parsePresentation(value);
  if (!view)
    return (
      <p className="field-help" role="status">
        This visual format is unavailable. The text response is still available.
      </p>
    );
  const fallback = (
    <div className="rich-text-fallback">
      <MarkdownContent content={view.fallback} sources={sources} />
    </div>
  );
  return (
    <section
      className={`visual-response ${view.version >= 2 ? 'rich-response' : ''}`}
      aria-label={view.title}
    >
      <InteractionProvider
        key={view.id ?? view.title}
        view={view}
        savePath={savePath}
        readOnly={readOnly}
        sources={sources}
      >
        <VisualBoundary key={JSON.stringify(view)} fallback={fallback}>
          <Suspense fallback={fallback}>
            <OpenUIResponse view={view} fallback={fallback} />
          </Suspense>
        </VisualBoundary>
      </InteractionProvider>
    </section>
  );
}
