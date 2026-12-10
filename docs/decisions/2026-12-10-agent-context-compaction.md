# Desktop Agent context compaction

The desktop assembles the inference transcript from the local session. When it reaches the gateway's 80-entry or 200,000-byte limit, it removes whole older turns before removing earlier tool rounds from the active turn. It retains the latest round's call IDs, arguments, and results together.

The first retained user message can carry a bounded historical excerpt. It includes a short excerpt from the earliest omitted user request, recent omitted replies and requests, and tool names, statuses, and file paths when present. It leaves the retained user text intact. The notes omit raw tool output and arguments. The app keeps the original local conversation and uses no extra inference request.

The inference gateway contract stays the same. The desktop also uses the signed-in catalogue's coding input allowance when available, or derives an estimate from the advertised context window and output reserve. It subtracts project guidance and framing and compacts earlier if the selected model has less room than the gateway ceiling. A short-lived in-memory cache reuses the model picker's catalogue and keys it to the current sign-in. If model metadata is unavailable, the transport limits apply.

Regression fixtures cover historical excerpts, compaction inside an active turn, and a selected model with a smaller input budget. The estimate uses bytes per token. Builds, tests, and live inference verification remain pending.

The desktop emits a `context-compacted` event when a prepared request omits earlier turns or tool rounds. The normal and split composers show the counts and whether earlier notes fit. The notice is kept in memory per session and clears when the next user turn starts. It is independent of the saved transcript.
