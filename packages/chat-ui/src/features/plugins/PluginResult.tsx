import { useState } from 'react';
import { ArrowUpRight, File, Image, Play } from 'lucide-react';
import { publicURL } from '../../shared/lib/presentation/common';

type Resource = { url: string; label: string; mime: string };

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function unpack(result: string) {
  let output: Record<string, unknown> | undefined;
  try {
    output = record(JSON.parse(result));
  } catch {
    return { text: result, resources: [] as Resource[] };
  }
  const fromMCP = output?.kind === 'mcp-result';
  const data = record(fromMCP ? output?.structuredContent : output);
  const resources = new Map<string, Resource>();
  function add(url: unknown, label: unknown, mime: unknown) {
    if (typeof url !== 'string' || !publicURL(url) || resources.size >= 4 || resources.has(url))
      return;
    resources.set(url, {
      url,
      label: typeof label === 'string' && label.trim() ? label.slice(0, 160) : 'Open result',
      mime: typeof mime === 'string' ? mime : '',
    });
  }
  if (fromMCP && Array.isArray(output?.resources)) {
    for (const value of output.resources.slice(0, 4)) {
      const item = record(value);
      if (item) add(item.url, item.label, item.mime);
    }
  }
  for (const value of [data, ...(Array.isArray(data?.outputs) ? data.outputs.slice(0, 4) : [])]) {
    const item = record(value);
    if (!item) continue;
    add(item.image_url ?? item.imageUrl, 'Image result', 'image/*');
    add(item.video_url ?? item.videoUrl, 'Video result', 'video/*');
    if (typeof item.mimeType === 'string') add(item.url, item.title, item.mimeType);
  }
  return {
    text: fromMCP ? (typeof output?.text === 'string' ? output.text : '') : result,
    data: fromMCP ? output?.structuredContent : undefined,
    limited: fromMCP && output?.limited === true,
    resources: [...resources.values()],
  };
}

function ResultResource({ resource }: { resource: Resource }) {
  const [expanded, setExpanded] = useState(false);
  const video = resource.mime.startsWith('video/');
  const image = resource.mime.startsWith('image/');
  const Icon = video ? Play : image ? Image : File;
  return (
    <div className="plugin-result-resource">
      <div>
        <Icon size={16} aria-hidden="true" />
        {video || image ? (
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Hide preview' : resource.label}
          </button>
        ) : (
          <span>{resource.label}</span>
        )}
        <a
          href={resource.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${resource.label} in a new tab`}
        >
          <ArrowUpRight size={16} />
        </a>
      </div>
      {expanded &&
        (video ? (
          <video
            src={resource.url}
            controls
            playsInline
            preload="none"
            aria-label={resource.label}
          />
        ) : (
          <img src={resource.url} alt={resource.label} referrerPolicy="no-referrer" />
        ))}
    </div>
  );
}

export default function PluginResult({ result }: { result: string }) {
  const { text, data, limited, resources } = unpack(result);
  return (
    <section className="plugin-result" aria-label="Tool result">
      {resources.map((item) => (
        <ResultResource key={item.url} resource={item} />
      ))}
      {limited && <p className="plugin-help">Some output could not be displayed here.</p>}
      {(text || data !== undefined) && (
        <details>
          <summary>{resources.length ? 'Result details' : 'View result'}</summary>
          {text && <pre>{text}</pre>}
          {data !== undefined && <pre>{JSON.stringify(data, null, 2)}</pre>}
        </details>
      )}
    </section>
  );
}
