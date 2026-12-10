# Stream Agent replies through the desktop gateway

Status: accepted

## Context

The inference service offers framed streaming for desktop turns. The
Tauri gateway used a JSON reply and displayed the full text at once.

## Decision

Request the server's newline-delimited JSON format. Forward visible text
as frames arrive. Wait for a validated completion frame before executing
tool calls, and do not retry a response once its stream has started.
Retain support for plain JSON replies. Send text, draft resets, and tool
activity through one ordered desktop event channel. Give every active
conversation its own assistant message reservation.

## Alternatives considered

Polling the completed HTTP result cannot surface model output early.
Executing tools before receiving a final call would risk running partial
or invalid arguments.

## Consequences

Tool rounds replace their transient draft with the tool activity. The
final assistant response is saved as before. Cancellation still operates
at turn-loop boundaries, so a blocked model read is not interrupted by
the cancellation flag.

## Evidence

Source implementation. The desktop build and live streaming behavior
remain unverified for this batch.

Supersedes: none.
