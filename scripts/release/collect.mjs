import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { assetName, platforms } from './platforms.mjs';

const { RELEASE_VERSION: version, RELEASE_PLATFORM: platformId } = process.env;
const platform = platforms.find(({ id }) => id === platformId);
if (!platform || !/^\d+\.\d+\.\d+$/.test(version ?? '')) {
  throw new Error('Expected a release version and a supported installer platform.');
}

const root = join('src-tauri', 'target', platform.target, 'release', 'bundle');
const output = 'release-assets';
await mkdir(output, { recursive: true });
for (const [bundle, extension] of Object.entries(platform.bundles)) {
  const directory = join(root, bundle);
  const candidates = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(`.${extension}`));
  if (candidates.length !== 1) {
    throw new Error(`Expected one ${extension} installer for ${platform.id}, found ${candidates.length}.`);
  }
  const name = assetName(version, platform.id, extension);
  await copyFile(join(directory, candidates[0].name), join(output, name));
  console.log(name);
}
