# Bounded Agent text search

The desktop Agent's `search_files` and `project_matches` tools use the existing Rust code-search crate. They retain literal matching by default and honor explicit regex mode and include globs when supplied. A scoped search traverses only the chosen folder and applies its ignore rules. Include globs that contain a slash are relative to the search folder. Returned paths are always relative to the Agent workspace, with a one-based line and column for opening the match.

The scanner visits files during traversal, so a timeout can return results already found. It checks the workspace fence before opening each file and shares the Agent turn's cancellation flag. The model sees a partial-results notice before the excerpts when the search reaches a cap. The existing tool output limit still applies and can spill long results into local app data.

This change covers the desktop Agent tool path. The Files pane's IPC search and the provider catalogue retain their existing contracts. The regression fixture exercises scope, ignore rules, a regex, a filename filter, and the returned path. The build, fixture, and large-repository benchmark have yet to run.
