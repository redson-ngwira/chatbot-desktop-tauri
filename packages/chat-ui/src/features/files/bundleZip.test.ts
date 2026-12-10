import { describe, expect, it } from 'vitest';
import { crc32, createStoreZip, normalizeZipEntryName } from './bundleZip';

const viewOf = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

describe('store-only bundle zip (A-21c)', () => {
  it('computes the standard CRC-32 check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('writes a valid store archive readable header-by-header', async () => {
    const blob = await createStoreZip([
      { name: 'a.txt', content: 'hello' },
      { name: 'dir/b.bin', content: new Uint8Array([0, 1, 2, 255]) },
      { name: 'a.txt', content: 'again' },
    ]);
    expect(blob.type).toBe('application/zip');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = viewOf(bytes);
    const decoder = new TextDecoder();

    // Local headers, in order, with the duplicate renamed.
    const names: string[] = [];
    let cursor = 0;
    while (view.getUint32(cursor, true) === 0x04034b50) {
      const method = view.getUint16(cursor + 8, true);
      const crc = view.getUint32(cursor + 14, true);
      const size = view.getUint32(cursor + 18, true);
      const nameLen = view.getUint16(cursor + 26, true);
      const extraLen = view.getUint16(cursor + 28, true);
      expect(method).toBe(0); // store, no compression
      const dataStart = cursor + 30 + nameLen + extraLen;
      const data = bytes.slice(dataStart, dataStart + size);
      expect(crc32(data)).toBe(crc);
      names.push(decoder.decode(bytes.slice(cursor + 30, cursor + 30 + nameLen)));
      cursor = dataStart + size;
    }
    expect(names).toEqual(['a.txt', 'dir/b.bin', 'a (2).txt']);
    expect(decoder.decode(bytes.slice(35, 40))).toBe('hello');

    // Central directory then end record agree on counts and size.
    const centralStart = cursor;
    let centralCount = 0;
    while (view.getUint32(cursor, true) === 0x02014b50) {
      centralCount++;
      cursor += 46 + view.getUint16(cursor + 28, true);
    }
    expect(centralCount).toBe(3);
    expect(view.getUint32(cursor, true)).toBe(0x06054b50);
    expect(view.getUint16(cursor + 10, true)).toBe(3);
    expect(view.getUint32(cursor + 12, true)).toBe(cursor - centralStart);
    expect(view.getUint32(cursor + 16, true)).toBe(centralStart);
    expect(cursor + 22).toBe(bytes.byteLength);
  });

  it('normalises unsafe entry names to relative archive paths', () => {
    expect(normalizeZipEntryName('../etc/passwd')).toBe('etc/passwd');
    expect(normalizeZipEntryName('/abs/path.txt')).toBe('abs/path.txt');
    expect(normalizeZipEntryName('C:\\win\\file.txt')).toBe('win/file.txt');
    expect(normalizeZipEntryName('a/./b/../c.txt')).toBe('a/b/c.txt');
    expect(normalizeZipEntryName('..')).toBe('file');
    expect(normalizeZipEntryName('')).toBe('file');
  });

  it('rejects an empty bundle instead of emitting an empty zip', async () => {
    await expect(createStoreZip([])).rejects.toThrow('No files to bundle.');
  });
});
