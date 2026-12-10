# Honor directory scope in Agent workspace tools

Status: accepted

## Context

The inference service sends a directory argument for listing and text
search. The local turn loop used that path as a filename filter for
listing and discarded it for search.

## Decision

Use one directory listing handler for the Agent and Files pane. List
immediate children, including empty folders. Search recursively within
the requested folder and return paths relative to the workspace.
Reject invalid directory arguments. Reuse the workspace path fence
for path validation and check each search candidate before reading.

## Alternatives considered

Filtering a workspace-wide search after execution would read outside
the requested scope and could exhaust the match limit before finding
anything in that folder.

## Consequences

The turn loop uses the existing `redchats-code-core` crate for its path
fence. This is an internal leaf dependency with workspace-compatible
licensing. It adds no external service or package. The recursive legacy
Files feed and the gateway request contract retain their shapes.

## Evidence

Source implementation. The translator fixture now expects the
directory argument to survive translation. Builds, tests, and live
interaction remain unverified for this batch.

Supersedes: none.
