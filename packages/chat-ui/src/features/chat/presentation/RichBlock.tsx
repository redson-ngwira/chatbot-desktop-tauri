import { lazy, Suspense } from 'react';
import type { PresentationBlock } from '../../../shared/lib/presentation';
import { isNativeClient } from '../../../shared/lib/client';
import MarkdownContent from '../rendering/MarkdownContent';
import DataTable from './DataTable';
import DataGraphic from './DataGraphic';
import ImageGallery from './ImageGallery';
import IllustratedSteps from './IllustratedSteps';
import Quiz from './Quiz';
import ChoiceForm from './ChoiceForm';
import InlineQuiz from './InlineQuiz';
import TopicCards from './TopicCards';
import VideoCards from './VideoCards';
const PlaceMap = lazy(() => import('./PlaceMap'));
import { useInteraction } from './InteractionContext';
const FunctionGraph = lazy(() => import('./FunctionGraph'));
export default function RichBlock({ block }: { block: PresentationBlock }) {
  const { sources } = useInteraction();
  switch (block.type) {
    case 'markdown':
      return <MarkdownContent content={block.text ?? ''} sources={sources} />;
    case 'table':
    case 'comparison':
      return <DataTable block={block} />;
    case 'metrics':
    case 'bar_chart':
      return <DataGraphic block={block} />;
    case 'function_graph':
      return (
        <Suspense
          fallback={
            <p className="field-help" role="status">
              Loading graph…
            </p>
          }
        >
          <FunctionGraph block={block} />
        </Suspense>
      );
    case 'choice_form':
      return <ChoiceForm key={block.id} block={block} />;
    case 'quiz':
      return block.quizMode === 'inline' ? <InlineQuiz block={block} /> : <Quiz block={block} />;
    case 'image_gallery':
      return !isNativeClient() ? (
        <ImageGallery images={block.images ?? []} title={block.title} layout="strip" />
      ) : (
        <section className="visual-image-section">
          <h3>{block.title}</h3>
          <ImageGallery images={block.images ?? []} title={block.title} layout={block.layout} />
        </section>
      );
    case 'topic_cards':
      return <TopicCards block={block} />;
    case 'video_cards':
      return <VideoCards block={block} />;
    case 'map':
      return (
        <Suspense
          fallback={
            <p className="field-help" role="status">
              Loading map…
            </p>
          }
        >
          <PlaceMap block={block} />
        </Suspense>
      );
    case 'steps':
      return <IllustratedSteps block={block} />;
  }
}
