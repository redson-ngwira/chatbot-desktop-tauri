import { clientFetch } from '../../shared/lib/client';
let running = 0;
type Job = { start: () => void };
const pending: Job[] = [];
function pump() {
  while (running < 2 && pending.length) {
    const next = pending.shift()!;
    running++;
    next.start();
  }
}
function abortError() {
  return new DOMException('Aborted', 'AbortError');
}
function wait(delay: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const abort = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, delay);
    signal.addEventListener('abort', abort, { once: true });
  });
}
async function request(id: string, signal: AbortSignal) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await clientFetch(`/api/uploads/${id}/thumbnail`, {
      signal,
      credentials: 'same-origin',
    });
    if (response.ok) return response.blob();
    if ((response.status === 503 || response.status === 409) && attempt < 2) {
      await response.body?.cancel();
      await wait(400 * (attempt + 1), signal);
      continue;
    }
    throw new Error('Image preview unavailable.');
  }
  throw new Error('Image preview unavailable.');
}
// Both browser and native grids use a bounded queue. Aborting a queued item
// removes it immediately; active requests release their slot after settling.
export function thumbnailBlob(id: string, signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    if (pending.length >= 256) {
      reject(new Error('Too many previews queued. Try again.'));
      return;
    }
    const cancel = () => {
      const index = pending.indexOf(job);
      if (index >= 0) {
        pending.splice(index, 1);
        reject(abortError());
      }
    };
    const job: Job = {
      start: () => {
        signal.removeEventListener('abort', cancel);
        if (signal.aborted) {
          reject(abortError());
          running--;
          pump();
          return;
        }
        void request(id, signal)
          .then(resolve, reject)
          .finally(() => {
            running--;
            pump();
          });
      },
    };
    signal.addEventListener('abort', cancel, { once: true });
    pending.push(job);
    pump();
  });
}
