# Notice

Portions adapted from Codex (https://github.com/openai/codex), Apache-2.0, 2026-12-08. Modifications: renamed packages/modules, split oversized files, minimal local AbsolutePathBuf.

The `absolute_path` submodule is a small fresh implementation of the
semantics used by the reference crate, without its schema/TypeScript
bindings; relative paths are rejected instead of being resolved against a
base path.

See `LICENSE-APACHE` for the full Apache License 2.0 text.
