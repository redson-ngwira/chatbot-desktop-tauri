import { ExternalLink } from 'lucide-react';
import type { PresentationBlock } from '../../../shared/lib/presentation';
import { openDetail } from '../details/store';
export default function TopicCards({ block }: { block: PresentationBlock }) {
  return (
    <section className="topic-cards" aria-label={block.title}>
      {block.topics?.map((topic, index) => (
        <article className="topic-card" key={`${topic.source.url}-${index}`}>
          {topic.image && (
            <button
              type="button"
              className="topic-thumbnail"
              aria-label={`About ${topic.title}`}
              onClick={() => openDetail({ kind: 'topic', topic })}
            >
              <img
                src={topic.image.url}
                alt={topic.image.title}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
              />
            </button>
          )}
          <div>
            <button
              type="button"
              className="discovery-title"
              onClick={() => openDetail({ kind: 'topic', topic })}
            >
              {topic.title}
            </button>
            <p>{topic.description}</p>
            <a href={topic.source.url} target="_blank" rel="noopener noreferrer">
              Visit source
              <ExternalLink size={12} />
            </a>
          </div>
        </article>
      ))}
    </section>
  );
}
