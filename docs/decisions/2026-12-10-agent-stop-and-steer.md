# Sequence Agent Stop and force send

Status: accepted

## Context

Force send asked the desktop to stop a turn and immediately sent another
request. The per-session execution lease still belonged to the old turn,
so the replacement could be refused. The Stop button also cleared its
sending state before the host settled.

## Decision

Track the active request promise across optimistic and persisted session
IDs. Force send requests cancellation and starts its replacement after
that request settles. Ordinary follow-ups can queue while a command
approval waits. The desktop uses a single cancellation flag for the
whole request, including startup and chained follow-ups.

## Alternatives considered

Allowing two concurrent turns for a conversation would let both mutate
the workspace and race to append results. Clearing the local busy state
at the click would hide the outstanding host operation.

## Consequences

Stop leaves pending follow-ups in the queue. An active model request or
command still needs to reach an existing cancellation boundary.

## Evidence

Source implementation. The cancellation fixture reflects the new busy
state. The build and live UI behavior remain unverified.

Supersedes: none.
