// Upload port fixtures: chat's own /api/uploads route shape
// (FormData `file`, Attachment JSON back) with a fake transport —
// no network, no Tauri invoke. A response without an id refuses.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UPLOAD_PATH, uploadAttachment } from './upload.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' },
  });
}

async function rejects_(promise: Promise<unknown>, re: RegExp): Promise<void> {
  try { await promise; } catch (error) {
    assert.ok(re.test(error instanceof Error ? error.message : String(error)));
    return;
  }
  assert.ok(false, 'expected the upload to reject');
}

const file = new File(['png-bytes'], 'shot.png', { type: 'image/png' });

describe('uploadAttachment', () => {
  it('POSTs FormData `file` to /api/uploads and maps the id to uploadId', async () => {
    let seenPath = '';
    let seenInit: RequestInit | undefined;
    const result = await uploadAttachment(file, {
      transport: async (path, init) => {
        seenPath = path;
        seenInit = init;
        return jsonResponse({ id: 'abc123', name: 'shot.png', mime: 'image/png', size: 9 });
      },
    });
    assert.equal(seenPath, UPLOAD_PATH);
    assert.equal(seenPath, '/api/uploads');
    assert.equal(seenInit?.method, 'POST');
    const form = seenInit?.body as FormData;
    const sent = form.get('file') as Blob;
    assert.ok(sent !== null);
    assert.equal(sent.type, 'image/png');
    assert.deepEqual(result, {
      uploadId: 'abc123', name: 'shot.png', mime: 'image/png', size: 9,
    });
  });

  it('refuses when the response carries no file id', async () => {
    await rejects_(
      uploadAttachment(file, { transport: async () => jsonResponse({ name: 'shot.png' }) }),
      /did not return a file ID/,
    );
  });

  it('surfaces the server error message on failure', async () => {
    await rejects_(
      uploadAttachment(file, {
        transport: async () => jsonResponse({ error: 'File too large.' }, 413),
      }),
      /File too large/,
    );
  });

  it('refuses an unreadable response body by name', async () => {
    await rejects_(
      uploadAttachment(file, {
        transport: async () => new Response('<html>nope</html>', { status: 200 }),
      }),
      /unreadable response/,
    );
  });
});
