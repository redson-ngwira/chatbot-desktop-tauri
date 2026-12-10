# Create workspace directories through the Agent

Status: accepted

## Context

The signed-in inference endpoint can advertise a directory tool. The
desktop previously omitted it and refused the tool at dispatch.

## Decision

In Build and Multitask turns, advertise the existing gateway capability
and create a single empty folder through the local filesystem handler.
Use the same edit-mode boundary as other workspace writes. The prepared
ticket path classifies creation as an edit and keeps its approval policy.
The path must be relative and its parent must already exist inside the
workspace. A successful result refreshes the workspace file surfaces.

## Alternatives considered

A shell command would add platform and sandbox dependencies to a simple
filesystem operation. Creating a placeholder file would change the
contents of the requested folder.

## Consequences

The handler refuses an existing destination, an absent parent, and
paths with traversal components. Workspace path resolution also refuses
dangling symlinks before appending missing path components. The gateway
retains its existing request shape.

## Evidence

Source implementation. The updated dispatch fixture covers success and
an existing destination when run. No live or platform check was run in
this change.

Supersedes: none.
