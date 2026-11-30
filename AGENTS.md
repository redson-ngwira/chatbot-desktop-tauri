# Working agreement

Redchats is a general-purpose assistant. This repository is the Tauri desktop client. The existing
GPUI client in `../desktop/` is out of scope: do not edit, delete or move it from work here.

## Finish the requested behavior

- Carry an authorized feature through the Vite host, the shared `chat-ui` snapshot and the Rust
  `src-tauri` bridge. Review cookies, streaming, cancellation, uploads, retries and failures.
- Treat `packages/chat-ui/` as a copy of `../website/packages/chat-ui`. Edit shared UI in the website
  repository, then re-copy the directory here. Do not create two diverging versions.
- Report partial implementation accurately. A static build or type check is not proof of live model
  behavior, Work execution, or OAuth.
- Track unresolved dependencies in the repository. Distinguish implemented, verified and planned.
- Fix known in-scope regressions before publishing the change. Build from committed files.

## Respect the user's resources

- Use free-tier-compatible deployment by default. No paid plans, APIs or services without approval.
- Preserve provider keys and runtime configuration. Keep secrets out of output and commits.
- Reuse existing crates and packages. Inspect a dependency before adding another.
- Batch related edits and independent reads. Use focused checks after an implementation batch.
- Do not ask the user to reconfirm authorized work. Ask only for information genuinely needed.
- Do not run billable model requests without explicit authorization.

## Follow the agreed product

- Keep the shared Work contract from `../website/docs/WORK_MODE_LOCK.md`. Do not add dashboards,
  output-format forms or decorative status panels to Work.
- Keep session cookies in Rust. Never expose them to the webview JavaScript or logs.
- Preserve account data, saved conversations and credentials during cleanup.

## Delivery

- Commit only requested changes and necessary dependencies.
- Follow existing push authorization. Distinguish committed, pushed, deployed and verified.
- End with the concrete result, verification performed and material remaining limitations.
