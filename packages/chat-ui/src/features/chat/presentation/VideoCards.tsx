import { ExternalLink, Play } from 'lucide-react';
import type { PresentationBlock } from '../../../shared/lib/presentation';
import { openDetail } from '../details/store';
export default function VideoCards({ block }: { block: PresentationBlock }) {
  return (
    <section className="video-cards" aria-label={block.title}>
      <h3>{block.title}</h3>
      <ol>
        {block.videos?.map((video) => (
          <li key={video.id}>
            <button
              type="button"
              className="video-thumbnail"
              onClick={() => openDetail({ kind: 'video', video })}
              aria-label={`View video details: ${video.title}`}
            >
              {video.thumbnail ? (
                <img
                  src={video.thumbnail}
                  alt={video.title}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Play size={25} />
              )}
              <span className="video-play-icon" aria-hidden="true">
                <Play size={17} />
              </span>
              {video.duration && <span className="video-duration">{video.duration}</span>}
            </button>
            <div className="video-copy">
              <button
                type="button"
                className="discovery-title"
                onClick={() => openDetail({ kind: 'video', video })}
              >
                {video.title}
              </button>
              {video.creator && <small>{video.creator}</small>}
              {(video.reason || video.description) && <p>{video.reason || video.description}</p>}
              <a href={video.url} target="_blank" rel="noopener noreferrer">
                Watch video
                <ExternalLink size={12} />
              </a>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
