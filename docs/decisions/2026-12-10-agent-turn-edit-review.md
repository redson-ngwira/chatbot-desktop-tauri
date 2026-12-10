# Review actual Agent edits in the transcript and side pane

Status: accepted

## Context

The Agent can write files directly. Its conversation showed edit status
and file names, but the Review action opened the workspace journal,
which uses a separate proposal workflow.

## Decision

Capture workspace snapshots before and after successful local file
mutations. Reuse the existing line-diff algorithm used by journal review.
Store bounded inline previews on the tool rows using the existing
transcript shape. The Files Changed card opens a review for that turn.
Repeated edits are shown in execution order, and their line counts are
not treated as a net file diff.

## Alternatives considered

Diffing a file against Git at card-open time would include unrelated
working tree changes and would lose the original state after later edits.
The journal is kept for its separate proposal and staging workflow.

## Consequences

Oversized or unavailable snapshots leave a successful edit with no
inline preview. The turn review is read-only and has a path to
Workspace Changes. This change adds no model request or external
dependency.

## Evidence

Source implementation. Builds, tests, and live UI behavior remain
unverified for this batch.

Supersedes: none.
