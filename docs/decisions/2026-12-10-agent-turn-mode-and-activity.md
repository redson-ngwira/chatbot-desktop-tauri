# Agent turn mode and activity

Status: accepted

## Context

Agent modes were prompt hints and the follow-up queue stored text alone.
Tool activity became visible after the host returned from the turn. The
composer and transcript need to reflect what the local engine executes.

## Decision

Pass the composer mode to the host on sends and queue entries. Capture the
selected model when queueing. Existing callers may omit these properties.
Read-only modes allow the workspace read and search tools through a host
allowlist after gateway tool translation. Build keeps its existing command
approval policy. The local engine emits tool starts and results with the
same identifiers it uses for settled transcript rows.

## Alternatives considered

Prompt-only mode can describe the desired behavior but cannot enforce it.
Using the shell classifier as a read-only sandbox would give a heuristic
control over filesystem permissions that it cannot enforce.

## Consequences

Ask, Plan, and Debug use file tools for exploration. A dedicated read-only
terminal sandbox would be a separate capability. The queue remains
in memory. The transcript can summarize confirmed file edits and open
individual files in the existing editor pane.

## Evidence

Source implementation. Live event ordering, approvals, and interactions
in the packaged app require verification.

Supersedes: none.
