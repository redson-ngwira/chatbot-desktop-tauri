# Save Agent plans as individual reviewable documents

Status: accepted

## Context

Plan mode and the plan editor worked independently. A model completion
could produce a plan without a document to review or hand off to Build.

## Decision

Ask the model in read-only Plan mode to identify a concrete plan with
a visible Markdown heading. Save recognized plans under an ID derived
from the completed assistant message and append a linked review card.
Build from the current saved document for that card. Use the existing
local Build path and keep the existing per-conversation manual plan
documents available.

## Alternatives considered

Storing every generated plan under the conversation ID could cause an
older card to build a different plan. Treating every response as a
completed plan would turn questions and status updates into documents.

## Consequences

The backend wire contract remains unchanged. Plan file saves use the
existing fenced atomic writer, and save failures surface in the UI.
Generated plans require the model to return the expected heading.

## Evidence

Source implementation. Build and live Plan interactions remain
unverified for this batch.

Supersedes: none.
