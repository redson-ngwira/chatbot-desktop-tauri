import { afterEach, describe, expect, it, vi } from 'vitest';
import { workspace } from './workspace';

const session = {
  user: null,
  configured: true,
  models: ['test/model'],
  registration: true,
  capabilities: {
    webSearch: true,
    pdf: true,
    images: true,
    office: true,
    fileGeneration: true,
    imageGeneration: true,
    transcription: true,
    speech: true,
  },
};
function respond(body: unknown, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}
afterEach(() => vi.restoreAllMocks());
describe('typed GraphQL transport', () => {
  it('sends named operations and variables using the existing session cookie', async () => {
    const fetch = respond({ data: { session } });
    expect(await workspace.session()).toEqual(session);
    const [url, options] = fetch.mock.calls[0];
    expect(String(url)).toBe('http://localhost/api/graphql');
    expect(options?.credentials).toBe('same-origin');
    expect(JSON.parse(options?.body as string).operationName).toBe('Session');
  });
  it('preserves false mutation values and omits unspecified fields', async () => {
    const conversation = {
      id: 'chat',
      title: 'Title',
      model: 'test/model',
      pinned: false,
      updatedAt: Date.now(),
    };
    const fetch = respond({ data: { updateConversation: conversation } });
    await workspace.update('chat', { pinned: false });
    expect(JSON.parse(fetch.mock.calls[0][1]?.body as string).variables).toEqual({
      id: 'chat',
      pinned: false,
    });
  });
  it('surfaces auth errors even when GraphQL returns HTTP 200', async () => {
    respond({
      data: null,
      errors: [{ message: 'Sign in to continue.', extensions: { status: 401 } }],
    });
    await expect(workspace.files()).rejects.toMatchObject({
      message: 'Sign in to continue.',
      status: 401,
    });
  });
  it('passes cancellation through without replacing AbortError', async () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new DOMException('Aborted', 'AbortError'));
    const controller = new AbortController();
    await expect(workspace.files(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch.mock.calls[0][1]?.signal).toBe(controller.signal);
  });
});
