# Supply workspace guidance and editor selections to the Agent

Status: accepted

## Context

The desktop opened files and inserted references in the composer, but
the signed-in gateway sent an empty structured project context.

## Decision

Load the bound workspace’s instruction file, preferring an override
when present. Add applicable nested instructions and bounded excerpts
for explicit editor selections. Carry selection metadata through
queued sends and approval continuations. Use the existing inference
request field and its file and byte limits.

## Alternatives considered

Using the globally selected directory for discovery could send material
from a different workspace than the one the Agent is editing. Sending
unrelated files or reading ancestors outside the bound workspace would
exceed the scope of the selected project.

## Consequences

Only fenced existing files can contribute excerpts. Missing files and
invalid paths remain textual references. Diff selections also remain
references because a proposed or deleted line may not match the
current workspace file. Upload decoding remains a separate path.

## Evidence

Source implementation. Builds, tests, and live model behavior remain
unverified for this batch.

Supersedes: none.
