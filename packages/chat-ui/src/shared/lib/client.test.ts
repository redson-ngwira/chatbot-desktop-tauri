import { afterEach, expect, it, vi } from 'vitest';
import { configureClient, clientFetch } from './client';
import { workspace } from '../graphql/workspace';
afterEach(() => {
  configureClient();
  vi.restoreAllMocks();
});
it('routes GraphQL through the configured native client without changing the operation', async () => {
  const request = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ data: { files: [] } }), {
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  configureClient({ request, saveFile: vi.fn() });
  expect(await workspace.files()).toEqual([]);
  expect(request.mock.calls[0][0]).toBe('/api/graphql');
  expect(JSON.parse(request.mock.calls[0][1].body).operationName).toBe('Files');
});
it('keeps non-API URLs out of native requests', async () => {
  const request = vi.fn();
  configureClient({ request, saveFile: vi.fn() });
  await expect(clientFetch('https://example.com/private')).rejects.toThrow(
    'Unsupported client request',
  );
  expect(request).not.toHaveBeenCalled();
});
