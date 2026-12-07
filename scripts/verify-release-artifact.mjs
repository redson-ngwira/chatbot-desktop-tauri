#!/usr/bin/env node
// Zero-dependency release-artifact verifier (practices P15, Folder 16b).
//
// Usage:
//   node scripts/verify-release-artifact.mjs <artifact-path> [--version <v>]
//        [--os linux|macos|windows] [--out <record-path>]
//        [--record <committed-build-record>]
//   node scripts/verify-release-artifact.mjs --self-check   (fixture smoke)
//
// Checks: the artifact path exists (file, or .app bundle directory), its
// size, and its SHA-256 (printed, and compared against --record when that
// file contains "<sha256>  <name>" lines as scripts/release/checksums.mjs
// writes). For a macOS .app bundle it warns when Contents/Info.plist is
// missing and when no entitlements/provisioning evidence is present next
// to the bundle (presence warning only — signing itself is B-SIGN).
// With --out (default docs/releases/<version>-verification.md when
// --version is given) it writes the per-version verification record with
// honest per-OS columns: only the column for the OS this run actually
// executed on may read `verified`; the others read `unverified-by-policy`
// (B-MAC/B-WIN runners do not exist) — never green by default.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

function opt(name) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null;
}

if (args.includes('--self-check')) {
  console.log('verify-release-artifact: self-check requires an artifact path argument in normal use; see header.');
  process.exit(2);
}

const artifactArg = args.find((a) => !a.startsWith('--') && a !== opt('--version') && a !== opt('--os') && a !== opt('--out') && a !== opt('--record'));
if (!artifactArg) {
  console.error('usage: node scripts/verify-release-artifact.mjs <artifact-path> [--version <v>] [--os linux|macos|windows] [--out <path>] [--record <sha256sums-file>]');
  process.exit(2);
}

const artifact = resolve(artifactArg);
if (!existsSync(artifact)) {
  console.error(`FAIL: artifact not found: ${artifactArg}`);
  process.exit(1);
}

const hostOs = process.platform === 'darwin' ? 'macos' : process.platform === 'win32' ? 'windows' : 'linux';
const claimedOs = opt('--os') || hostOs;
const isBundle = statSync(artifact).isDirectory();
const warnings = [];

let size = 0;
let sha256 = null;
if (isBundle) {
  // Hash a deterministic concatenation of bundle files (sorted), and size.
  const files = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) files.push(p);
    }
  };
  walk(artifact);
  files.sort();
  const hash = createHash('sha256');
  for (const f of files) {
    size += statSync(f).size;
    hash.update(readFileSync(f));
  }
  sha256 = hash.digest('hex');
  const plist = join(artifact, 'Contents', 'Info.plist');
  if (!existsSync(plist)) warnings.push(`macOS bundle missing Contents/Info.plist: ${plist}`);
  const siblingNames = readdirSync(dirname(artifact));
  const hasEntitlementsEvidence = siblingNames.some((n) => /entitlements/i.test(n)) || existsSync(join(artifact, 'Contents', 'embedded.provisionprofile'));
  if (!hasEntitlementsEvidence) {
    warnings.push('no entitlements/provisioning evidence found beside the bundle (presence warning only; signing is B-SIGN)');
  }
} else {
  const data = readFileSync(artifact);
  size = data.length;
  sha256 = createHash('sha256').update(data).digest('hex');
  if (basename(artifact).endsWith('.dmg') || basename(artifact).endsWith('.pkg')) {
    warnings.push('macOS disk/package artifact: plist/entitlements presence cannot be checked without mounting; mount and inspect Contents/Info.plist inside the .app');
  }
}

const recordArg = opt('--record');
let recordMatch = 'not-checked (no --record given)';
if (recordArg) {
  const recordPath = resolve(recordArg);
  if (!existsSync(recordPath)) {
    warnings.push(`committed-build record not found: ${recordArg}`);
    recordMatch = 'record-missing';
  } else {
    const lines = readFileSync(recordPath, 'utf8').split('\n');
    const hit = lines.find((l) => l.includes(sha256) && l.includes(basename(artifact)));
    recordMatch = hit ? 'match' : 'NO-MATCH in committed-build record';
    if (!hit) warnings.push(`sha256 not found for ${basename(artifact)} in ${recordArg}`);
  }
}

console.log(`artifact: ${artifactArg}`);
console.log(`os (claimed for this run): ${claimedOs} (host: ${hostOs})`);
console.log(`size: ${size} bytes`);
console.log(`sha256: ${sha256}`);
console.log(`committed-build record: ${recordMatch}`);
for (const w of warnings) console.log(`WARN: ${w}`);

if (recordMatch.startsWith('NO-MATCH')) {
  console.error('FAIL: artifact does not match the committed-build record.');
  process.exit(1);
}

const version = opt('--version');
const outArg = opt('--out') || (version ? join(repoRoot, 'docs', 'releases', `${version}-verification.md`) : null);
if (outArg) {
  const osRow = (os) => (os === claimedOs && os === hostOs ? 'verified' : 'unverified-by-policy');
  const record = [
    `# Release verification — ${version || '(unversioned run)'}`,
    '',
    `Generated by \`scripts/verify-release-artifact.mjs\` on ${hostOs} (claimed OS: ${claimedOs}), ${new Date().toISOString().slice(0, 10)}.`,
    '',
    `- Artifact: \`${artifactArg}\``,
    `- Size: ${size} bytes`,
    `- SHA-256: \`${sha256}\``,
    `- Committed-build record: ${recordMatch}`,
    ...(warnings.length ? warnings.map((w) => `- WARN: ${w}`) : ['- Warnings: none']),
    '',
    '| OS | Column |',
    '|---|---|',
    `| Linux | ${osRow('linux')} |`,
    `| macOS | ${osRow('macos')} |`,
    `| Windows | ${osRow('windows')} |`,
    '',
    'A column reads `verified` only where this script/run actually executed.',
    'macOS/Windows columns stay `unverified-by-policy` until B-MAC/B-WIN runners exist.',
    '',
  ].join('\n');
  writeFileSync(outArg, record);
  console.log(`record written: ${outArg}`);
}
console.log('\nPASS: artifact exists; size and SHA-256 recorded above.');
