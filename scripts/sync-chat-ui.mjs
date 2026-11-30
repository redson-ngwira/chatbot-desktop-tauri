import { cp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

// The Tauri host deliberately uses a verbatim copy of the website's shared UI.
// Edit shared UI in the website repo, then run `npm run ui:sync` here.
const source = resolve(process.cwd(), '../website/packages/chat-ui');
const target = resolve(process.cwd(), 'packages/chat-ui');

await rm(target, { recursive: true, force: true });
await cp(source, target, { recursive: true });
console.log(`Synced ${source} -> ${target}`);
