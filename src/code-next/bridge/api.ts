/**
 * Typed Tauri bridge for Code mode — re-export barrel.
 *
 * Implementation is split by domain (command names and argument shapes
 * unchanged, one wrapper per frozen command in
 * `docs/code-rewrite-p0.md`):
 * - `api-files.ts` — folder/files/projects/search
 * - `api-git.ts` — git/PR/worktrees
 * - `api-execution.ts` — changes/context/execution/local model/
 *   capabilities, plus `buildApproval`
 * - `api-preview.ts` — preview commands
 *
 * Existing imports from `./api` / `../../bridge/api` keep working.
 */
export * from './api-files';
export * from './api-git';
export * from './api-execution';
export * from './api-preview';
