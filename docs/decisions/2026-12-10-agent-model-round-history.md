# Preserve Agent tool batches in model history

Status: accepted

## Context

Multiple rounds can add consecutive tool results without an intervening
assistant message. Treating those results as one batch rejected ordinary
longer tasks once the merged batch exceeded the inference contract.

## Decision

Record the model round as a suffix of the desktop-generated tool row ID.
Preserve each batch boundary in the projected transcript and continue
reading rows saved before that suffix existed. Restore the turn counter
from saved tool rows to avoid reissuing their IDs after reopening.

## Alternatives considered

Splitting tools by batch size would satisfy a wire limit but would invent
boundaries different from the ones used by the model.

## Consequences

History trimming preserves the latest represented tool batch. If that
batch cannot fit, the gateway reports the limit instead of asking the
model to proceed without its results. The desktop also records a visible
message when the turn reaches the local action limit.

## Evidence

Source implementation with a regression fixture for adjacent rounds.
The fixture, build, and live flow were not run in this batch.

Supersedes: none.
