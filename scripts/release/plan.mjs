import { appendFileSync, readFileSync } from 'node:fs';
import { platforms } from './platforms.mjs';

const prefix = 'tauri-v';
const segmentLimit = 65_535;
const pattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function parse(version) {
  if (!pattern.test(version)) throw new Error(`Invalid desktop version: ${version}`);
  const parts = version.split('.').map(Number);
  if (parts.some((part) => part > segmentLimit)) {
    throw new Error(`Desktop version exceeds the installer limit: ${version}`);
  }
  return parts;
}

function compare(a, b) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function increment(parts) {
  const next = parts.slice();
  for (let index = next.length - 1; index >= 0; index--) {
    if (next[index] < segmentLimit) {
      next[index]++;
      return next;
    }
    next[index] = 0;
  }
  throw new Error('No installer version remains in the supported range.');
}

function tags(path) {
  return readFileSync(path, 'utf8').split(/\r?\n/)
    .filter((tag) => tag.startsWith(prefix))
    .map((tag) => tag.slice(prefix.length))
    .filter((version) => pattern.test(version))
    .map(parse)
    .sort(compare);
}

const config = JSON.parse(readFileSync(new URL('../../src-tauri/tauri.conf.json', import.meta.url)));
const minimum = parse(config.version);
const [allTagsPath, headTagsPath] = process.argv.slice(2);
if (!allTagsPath || !headTagsPath) throw new Error('Provide all release tags and release tags at HEAD.');
const latest = tags(allTagsPath).at(-1);
const current = tags(headTagsPath).at(-1);
const version = (current ?? (latest && compare(latest, minimum) >= 0 ? increment(latest) : minimum)).join('.');
const tag = prefix + version;
const matrix = JSON.stringify({ include: platforms.map(({ id, runner, target, bundles }) => ({
  id, runner, target, bundles: Object.keys(bundles).join(','),
})) });
const output = `version=${version}\ntag=${tag}\nmatrix=${matrix}\n`;
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
else process.stdout.write(output);
