const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 1500;

export function retryCount(path: string, body?: BodyInit | null): number {
  if (path !== '/api/graphql' || typeof body !== 'string') return 1;
  try {
    const { query } = JSON.parse(body) as { query?: unknown };
    return typeof query === 'string' && /^\s*(?:query\b|\{)/.test(query) ? MAX_ATTEMPTS : 1;
  } catch {
    return 1;
  }
}

export function isRetryableResponse(response: Response, path: string): boolean {
  const type = response.headers.get('content-type') || '';
  if (response.status === 429 || response.status >= 500) return true;
  // A cold Render instance can return an HTML wake-up page with HTTP 200.
  return path.startsWith('/api/graphql') && response.status === 200 && !/json/i.test(type);
}

export function isRetryableError(error: unknown): boolean {
  return (error as { name?: string } | null)?.name !== 'AbortError';
}

export async function waitBeforeRetry(index: number, signal?: AbortSignal): Promise<boolean> {
  const delay = BASE_DELAY_MS * (index + 1);
  return new Promise<boolean>((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve(true);
    }, delay);
    const abort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener('abort', abort, { once: true });
  });
}
