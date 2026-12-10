// Minimal store-only ZIP writer for multi-file deliverables (A-21c).
//
// No compression: each entry is stored verbatim (method 0) with its
// CRC-32 in the local and central headers, so the archive is small,
// dependency-free, and readable by any standard unzip tool. Chosen over
// adding jszip/fflate: neither is in the website/chat-ui dependency set,
// and a bounded file bundle does not need deflate.

// --- CRC-32 (IEEE, polynomial 0xEDB88320) --------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// --- Entry shape -----------------------------------------------------------

export type BundleZipEntry = {
  name: string;
  /** Text (UTF-8 encoded), raw bytes, or a Blob/File read by the caller seam. */
  content: string | Uint8Array | Blob;
};

const encoder = new TextEncoder();
const MAX_NAME_BYTES = 0xffff;
const MAX_ENTRIES = 0xffff;

/**
 * Normalise an entry name to a safe relative archive path: backslashes
 * become slashes, leading slashes/drive prefixes and `.`/`..` segments
 * are dropped, and an empty result falls back to `file`.
 * Duplicate names are disambiguated by the caller-visible suffix ` (2)`.
 */
export function normalizeZipEntryName(name: string): string {
  const cleaned = name
    .replace(/\\/g, '/')
    .replace(/^[a-zA-Z]:\//, '')
    .replace(/^\/+/, '')
    .split('/')
    .filter((part) => part !== '' && part !== '.' && part !== '..')
    .join('/');
  return cleaned === '' ? 'file' : cleaned;
}

function dedupe(names: Set<string>, name: string): string {
  if (!names.has(name)) {
    names.add(name);
    return name;
  }
  const slash = name.lastIndexOf('/');
  const dot = name.lastIndexOf('.');
  const stem = dot > slash ? name.slice(0, dot) : name;
  const ext = dot > slash ? name.slice(dot) : '';
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!names.has(candidate)) {
      names.add(candidate);
      return candidate;
    }
  }
}

async function entryBytes(content: BundleZipEntry['content']): Promise<Uint8Array> {
  if (typeof content === 'string') return encoder.encode(content);
  if (content instanceof Uint8Array) return new Uint8Array(content);
  return new Uint8Array(await content.arrayBuffer());
}

// Fixed DOS timestamp (1980-01-01 00:00:00) keeps output deterministic.
const DOS_TIME = 0;
const DOS_DATE = 0x21; // 1980-01-01
const UTF8_FLAG = 0x0800;
// ZIP64 is intentionally unsupported: bundles here are far below 4 GiB.
const MAX_ENTRY_BYTES = 0xffffffff;

export async function createStoreZip(entries: readonly BundleZipEntry[]): Promise<Blob> {
  if (entries.length === 0) throw new Error('No files to bundle.');
  if (entries.length > MAX_ENTRIES) throw new Error('Too many files to bundle.');

  const seen = new Set<string>();
  const prepared: { nameBytes: Uint8Array; data: Uint8Array; crc: number; offset: number }[] = [];
  let offset = 0;
  let total = 0;
  for (const entry of entries) {
    const data = await entryBytes(entry.content);
    if (data.byteLength > MAX_ENTRY_BYTES)
      throw new Error(`File too large to bundle: ${entry.name}`);
    const nameBytes = encoder.encode(dedupe(seen, normalizeZipEntryName(entry.name)));
    if (nameBytes.byteLength > MAX_NAME_BYTES)
      throw new Error(`File name too long to bundle: ${entry.name}`);
    prepared.push({ nameBytes, data, crc: crc32(data), offset });
    offset += 30 + nameBytes.byteLength + data.byteLength;
    total += 30 + nameBytes.byteLength + data.byteLength;
    if (total > MAX_ENTRY_BYTES) throw new Error('Bundle is too large.');
  }

  const centralStart = offset;
  let centralSize = 0;
  for (const item of prepared) centralSize += 46 + item.nameBytes.byteLength;
  const out = new Uint8Array(centralStart + centralSize + 22);
  const view = new DataView(out.buffer);
  let cursor = 0;

  for (const item of prepared) {
    view.setUint32(cursor, 0x04034b50, true); // local file header
    view.setUint16(cursor + 4, 20, true); // version needed
    view.setUint16(cursor + 6, UTF8_FLAG, true);
    view.setUint16(cursor + 8, 0, true); // method: store
    view.setUint16(cursor + 10, DOS_TIME, true);
    view.setUint16(cursor + 12, DOS_DATE, true);
    view.setUint32(cursor + 14, item.crc, true);
    view.setUint32(cursor + 18, item.data.byteLength, true);
    view.setUint32(cursor + 22, item.data.byteLength, true);
    view.setUint16(cursor + 26, item.nameBytes.byteLength, true);
    view.setUint16(cursor + 28, 0, true); // extra length
    out.set(item.nameBytes, cursor + 30);
    out.set(item.data, cursor + 30 + item.nameBytes.byteLength);
    cursor += 30 + item.nameBytes.byteLength + item.data.byteLength;
  }

  for (const item of prepared) {
    view.setUint32(cursor, 0x02014b50, true); // central directory header
    view.setUint16(cursor + 4, 20, true); // version made by
    view.setUint16(cursor + 6, 20, true); // version needed
    view.setUint16(cursor + 8, UTF8_FLAG, true);
    view.setUint16(cursor + 10, 0, true); // method: store
    view.setUint16(cursor + 12, DOS_TIME, true);
    view.setUint16(cursor + 14, DOS_DATE, true);
    view.setUint32(cursor + 16, item.crc, true);
    view.setUint32(cursor + 20, item.data.byteLength, true);
    view.setUint32(cursor + 24, item.data.byteLength, true);
    view.setUint16(cursor + 28, item.nameBytes.byteLength, true);
    view.setUint16(cursor + 30, 0, true); // extra
    view.setUint16(cursor + 32, 0, true); // comment
    view.setUint16(cursor + 34, 0, true); // disk number
    view.setUint16(cursor + 36, 0, true); // internal attributes
    view.setUint32(cursor + 38, 0, true); // external attributes
    view.setUint32(cursor + 42, item.offset, true);
    out.set(item.nameBytes, cursor + 46);
    cursor += 46 + item.nameBytes.byteLength;
  }

  view.setUint32(cursor, 0x06054b50, true); // end of central directory
  view.setUint16(cursor + 4, 0, true);
  view.setUint16(cursor + 6, 0, true);
  view.setUint16(cursor + 8, prepared.length, true);
  view.setUint16(cursor + 10, prepared.length, true);
  view.setUint32(cursor + 12, centralSize, true);
  view.setUint32(cursor + 16, centralStart, true);
  view.setUint16(cursor + 20, 0, true); // comment length

  return new Blob([out], { type: 'application/zip' });
}

/** Convenience: bundle text/byte entries and download the resulting zip. */
export async function downloadBundleZip(
  entries: readonly BundleZipEntry[],
  filename = 'redchats-files.zip',
  download: (filename: string, blob: Blob) => Promise<void> | void,
): Promise<void> {
  const blob = await createStoreZip(entries);
  await download(filename, blob);
}
