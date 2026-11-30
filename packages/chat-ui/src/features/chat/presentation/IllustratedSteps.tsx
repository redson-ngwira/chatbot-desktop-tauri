import type { PresentationBlock } from '../../../shared/lib/presentation';
import MarkdownContent from '../rendering/MarkdownContent';
import ImageGallery from './ImageGallery';
export default function IllustratedSteps({ block }: { block: PresentationBlock }) {
  return (
    <section className="visual-steps">
      <h3>{block.title}</h3>
      <ol>
        {block.steps?.map((step, i) => (
          <li key={i}>
            {step.image && (
              <div className="step-image">
                <ImageGallery images={[step.image]} title={step.image.title} compact />
              </div>
            )}
            <div className="step-copy">
              <h4>
                Step {i + 1}: {step.title}
              </h4>
              <MarkdownContent content={step.text} />
              {step.image && (
                <a
                  className="step-source"
                  href={step.image.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Image source
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
