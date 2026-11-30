import { describe, it, expect } from 'vitest';
import { readEvents } from './api';

describe('stream transport', () => {
  it('handles arbitrarily split frames and UTF-8 characters', async () => {
    const bytes = new TextEncoder().encode(
      'event: delta\ndata: {"text":"Hello 🌍"}\n\nevent: done\ndata: {"status":"complete"}\n\n',
    );
    const response = new Response(
      new ReadableStream({
        start(controller) {
          for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
          controller.close();
        },
      }),
    );
    const result: unknown[] = [];
    await readEvents(response, (event, data) => result.push([event, data]));
    expect(result).toEqual([
      ['delta', { text: 'Hello 🌍' }],
      ['done', { status: 'complete' }],
    ]);
  });
  it('does not report a truncated stream as complete', async () => {
    const response = new Response('event: delta\ndata: {"text":"partial"}\n\n');
    await expect(readEvents(response, () => {})).rejects.toThrow('Connection interrupted');
  });
  it('rejects malformed events', async () => {
    await expect(
      readEvents(new Response('event: delta\ndata: invalid\n\n'), () => {}),
    ).rejects.toThrow();
  });
  it('handles CRLF frame boundaries split across chunks', async () => {
    const chunks = ['event: done\r', '\ndata: {"status":"complete"}\r', '\n\r', '\n'];
    const response = new Response(
      new ReadableStream({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
          controller.close();
        },
      }),
    );
    const result: unknown[] = [];
    await readEvents(response, (event, data) => result.push([event, data]));
    expect(result).toEqual([['done', { status: 'complete' }]]);
  });
});
