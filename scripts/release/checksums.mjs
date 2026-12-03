import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assetName, platforms } from './platforms.mjs';

const version = process.env.RELEASE_VERSION;
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error('Expected a release version.');

const directory = 'release-assets';
const expected = platforms.flatMap((platform) =>
  Object.values(platform.bundles).map((ext) => assetName(version, platform.id, ext)),
).sort();

const actual = (await readdir(directory)).filter((name) => name !== 'SHA256SUMS').sort();
if (actual.join('\n') !== expected.join('\n')) throw new Error('The installer set is incomplete or unexpected.');

const lines = [];
for (const name of expected) {
  const path = join(directory, name);
  const info = await stat(path);
  if (!info.isFile() || !info.size) throw new Error(`Installer is empty or invalid: ${name}`);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  lines.push(`${hash.digest('hex')}  ${name}`);
}
await writeFile(join(directory, 'SHA256SUMS'), `${lines.join('\n')}\n`);
