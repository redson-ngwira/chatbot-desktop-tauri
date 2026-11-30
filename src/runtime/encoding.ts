const encoder = new TextEncoder();

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += step) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + step));
  }
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function concat(parts: Uint8Array[]): Uint8Array {
  let length = 0;
  for (const part of parts) length += part.length;
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function quoted(value: string): string {
  return value.replace(/[\r\n"]/g, ' ');
}

// FormData has no readable boundary in the webview, so build the multipart
// body here with an explicit one and send the matching Content-Type to Rust.
async function encodeForm(form: FormData, headers: Headers): Promise<Uint8Array> {
  const boundary = `----Redchats${crypto.randomUUID().replace(/-/g, '')}`;
  const parts: Uint8Array[] = [];
  for (const [key, value] of form.entries()) {
    parts.push(encoder.encode(`--${boundary}\r\n`));
    if (typeof value === 'string') {
      parts.push(
        encoder.encode(
          `Content-Disposition: form-data; name="${quoted(key)}"\r\n\r\n${value}\r\n`,
        ),
      );
      continue;
    }
    const file = value as File;
    parts.push(
      encoder.encode(
        `Content-Disposition: form-data; name="${quoted(key)}"; filename="${quoted(
          file.name || 'file',
        )}"\r\nContent-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`,
      ),
    );
    parts.push(new Uint8Array(await file.arrayBuffer()));
    parts.push(encoder.encode('\r\n'));
  }
  parts.push(encoder.encode(`--${boundary}--\r\n`));
  headers.set('Content-Type', `multipart/form-data; boundary=${boundary}`);
  return concat(parts);
}

export async function encodeBody(
  body: BodyInit | null | undefined,
  headers: Headers,
): Promise<string | null> {
  if (body == null) return null;
  if (typeof body === 'string') return toBase64(encoder.encode(body));
  if (body instanceof FormData) return toBase64(await encodeForm(body, headers));
  if (body instanceof URLSearchParams) return toBase64(encoder.encode(body.toString()));
  if (body instanceof ArrayBuffer) return toBase64(new Uint8Array(body));
  if (ArrayBuffer.isView(body)) {
    return toBase64(new Uint8Array(body.buffer, body.byteOffset, body.byteLength));
  }
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    return toBase64(new Uint8Array(await body.arrayBuffer()));
  }
  return toBase64(encoder.encode(String(body)));
}
