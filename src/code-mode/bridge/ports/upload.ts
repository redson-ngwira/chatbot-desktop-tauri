// Attachment upload port (code-mode paste/drop intake).
// Endpoint evidence (synced chat-ui, the only legitimate source):
// `packages/chat-ui/src/shared/lib/media.ts` `uploadFile` POSTs
// FormData field `file` to `/api/uploads` (plain mode; `?mode=work`
// and `?mode=library` are chat workspace/library variants this
// surface does not use) and returns the Attachment JSON. In the
// desktop host that call rides `clientFetch` → the configured
// runtime request; here we call the same runtime `request()`
// directly, whose `encodeBody` already builds the multipart body
// (and Content-Type) for FormData. The returned `id` is the
// persisted turn-attachment `uploadId` (B-M4): without it a tray
// entry refuses to send, so a response without an id is an error,
// never a silent strip.

// The runtime request module is imported lazily at call time:
// its extensionless internal imports are Vite/Tauri-resolvable but
// not Node-ESM-resolvable, and injected-transport tests must never
// load it (see upload.test.ts).

export const UPLOAD_PATH = '/api/uploads';

export interface UploadedAttachment {
  uploadId: string;
  name: string;
  mime: string;
  size?: number;
}

/** Injectable transport (tests use a fake; default is runtime request). */
export type UploadTransport = (path: string, init: RequestInit) => Promise<Response>;

export interface UploadPastedFileLike {
  name?: string;
  type?: string;
  size?: number;
}

interface UploadResponseBody {
  id?: unknown;
  uploadId?: unknown;
  name?: unknown;
  mime?: unknown;
  size?: unknown;
  error?: unknown;
}

export async function uploadAttachment(
  file: Blob & UploadPastedFileLike,
  opts: { transport?: UploadTransport; signal?: AbortSignal; name?: string } = {},
): Promise<UploadedAttachment> {
  const transport = opts.transport
    ?? (await import('../../../runtime/request.ts')).request;
  const name = opts.name ?? file.name ?? 'file';
  const form = new FormData();
  form.append('file', file as File, name);
  const response = await transport(UPLOAD_PATH, {
    method: 'POST',
    body: form,
    ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
  });
  let body: UploadResponseBody;
  try {
    body = await response.json() as UploadResponseBody;
  } catch {
    throw new Error('The upload server returned an unreadable response.');
  }
  if (!response.ok) {
    throw new Error(typeof body.error === 'string' && body.error !== ''
      ? body.error : `Upload failed (${response.status}).`);
  }
  const uploadId = typeof body.id === 'string' && body.id !== '' ? body.id
    : typeof body.uploadId === 'string' ? body.uploadId : '';
  if (uploadId === '') {
    throw new Error('The upload did not return a file ID.');
  }
  return {
    uploadId,
    name: typeof body.name === 'string' && body.name !== '' ? body.name : name,
    mime: typeof body.mime === 'string' && body.mime !== ''
      ? body.mime : (file.type ?? 'application/octet-stream'),
    ...(typeof body.size === 'number' ? { size: body.size } : {}),
  };
}
