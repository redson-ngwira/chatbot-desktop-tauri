import { useState } from 'react';
import MarkdownContent from '../rendering/MarkdownContent';
import { ExternalLink, Play } from 'lucide-react';
import type { VideoCard } from '../../../shared/lib/presentation';
export default function VideoDetails({ video }: { video: VideoCard }) {
  const [playing, setPlaying] = useState(false);
  return (
    <>
      {playing && video.embedId ? (
        <div className="detail-video-player">
          <iframe
            title={video.title}
            src={`https://www.youtube-nocookie.com/embed/${video.embedId}?rel=0`}
            loading="lazy"
            allow="encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation"
          />
        </div>
      ) : (
        video.thumbnail && (
          <img
            className="detail-hero"
            src={video.thumbnail}
            alt={video.title}
            referrerPolicy="no-referrer"
          />
        )
      )}
      <h3>{video.title}</h3>
      <p className="detail-meta">
        {[video.creator, video.duration, video.published].filter(Boolean).join(' · ')}
      </p>
      <div className="detail-actions">
        {video.embedId && !playing && (
          <button type="button" className="secondary-button" onClick={() => setPlaying(true)}>
            <Play size={15} />
            Play video
          </button>
        )}
        <a className="detail-outbound" href={video.url} target="_blank" rel="noopener noreferrer">
          Watch on original site
          <ExternalLink size={14} />
        </a>
      </div>
      {video.summary && (
        <>
          <h4>AI overview</h4>
          <MarkdownContent content={video.summary} />
        </>
      )}
      {video.description && (
        <>
          <h4>Search description</h4>
          <p>{video.description}</p>
        </>
      )}
      {playing && (
        <p className="detail-meta">If playback is unavailable, use the original-site link.</p>
      )}
    </>
  );
}
