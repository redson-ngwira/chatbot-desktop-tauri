import { clientFetch } from '../../shared/lib/client';

export type FileShare = {
  shared: boolean;
  token: string;
  path: string;
  url: string;
  name?: string;
};

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `Request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

export const fileShareAPI = {
  get(id: string): Promise<FileShare> {
    return clientFetch(`/api/uploads/${encodeURIComponent(id)}/share`).then((response) =>
      json<FileShare>(response),
    );
  },
  create(id: string): Promise<FileShare> {
    return clientFetch(`/api/uploads/${encodeURIComponent(id)}/share`, { method: 'POST' }).then(
      (response) => json<FileShare>(response),
    );
  },
  revoke(id: string): Promise<FileShare> {
    return clientFetch(`/api/uploads/${encodeURIComponent(id)}/share`, { method: 'DELETE' }).then(
      (response) => json<FileShare>(response),
    );
  },
};
