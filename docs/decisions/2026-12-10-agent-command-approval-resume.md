# Resume Agent inference after a command decision

Status: accepted

## Context

The Agent stopped for command approval. The frontend ran an approved
command through a separate endpoint and appended a new tool row with
no provider call identity. The model could not reliably use that result.

## Decision

Address each pending command by its host-minted approval ID. Keep the
tool row, exact command, mode, and model selection with the pending
record. Resume after writing the outcome into the original row. Reject
records a tool failure and continues without executing the command.
Approve retains the existing sandbox and hard execution denies.

## Alternatives considered

Sending a fresh user message after approval obscures the model call that
requested the command. Replaying a pending tool call based on frontend
arguments would let a stale approval target the wrong command.

## Consequences

One in-flight send or approval request holds a lease per session. The
approval is consumed before execution to prevent replay. The recorded
row is saved before resuming inference. A restart drops unresolved
approval records, and an in-flight command still cannot be interrupted
by the cooperative cancellation flag. This does not resume any remaining
calls in the interrupted tool batch. The model can choose its next
actions after seeing the resolved result.

## Evidence

Source implementation. Existing wire fixtures reflect the new decision
command. Live behavior and platform checks remain unverified.

Supersedes: none.
