import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { configureClient } from '../../shared/lib/client';
import MediaPlayer from './MediaPlayer';
import { mediaKind } from './mediaKind';

describe('attachment playback', () => {
  it('uses the declared stream type ahead of the filename', () => {
    expect(mediaKind({ name: 'clip.mp4', mime: 'audio/mp4' })).toBe('audio');
    expect(mediaKind({ name: 'movie.webm', mime: 'video/webm' })).toBe('video');
    expect(mediaKind({ name: 'voice.MP3' })).toBe('audio');
    expect(mediaKind({ name: 'file.mp4', mime: 'text/html' })).toBeUndefined();
  });

  it('offers inline video controls without autoplay or eager loading', () => {
    const html = renderToStaticMarkup(
      createElement(MediaPlayer, {
        name: 'movie.mp4',
        path: '/api/uploads/one',
        kind: 'video',
        compact: true,
      }),
    );
    expect(html).toContain('<video');
    expect(html).toContain('aria-label="movie.mp4"');
    expect(html).toContain('preload="none"');
    expect(html.toLowerCase()).not.toContain('autoplay');
  });

  it('keeps native thread media behind an explicit load action', () => {
    configureClient({
      request: async () => {
        throw new Error('Unexpected media fetch');
      },
      saveFile: async () => {},
    });
    try {
      const html = renderToStaticMarkup(
        createElement(MediaPlayer, {
          name: 'beep.mp3',
          path: '/api/uploads/one',
          kind: 'audio',
          compact: true,
        }),
      );
      expect(html).toContain('Load audio preview');
      expect(html).not.toContain('/api/uploads/one');
    } finally {
      configureClient(undefined);
    }
  });
});
