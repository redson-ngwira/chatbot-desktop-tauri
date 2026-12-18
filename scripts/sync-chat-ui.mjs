import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const release = fileURLToPath(new URL('../../redchats-interfaces/scripts/snapshot.mjs', import.meta.url));
const flags = process.argv.includes('--check') ? [] : ['--apply'];
execFileSync(process.execPath, [release, 'desktop-tauri', ...flags], { stdio: 'inherit' });
