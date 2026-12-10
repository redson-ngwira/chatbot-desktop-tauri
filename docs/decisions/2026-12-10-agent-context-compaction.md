# Desktop Agent context compaction

The desktop assembles the inference transcript from the local session. When it reaches the gateway's 80-entry or 200,000-byte limit, it removes whole older turns before removing earlier tool rounds from the active turn. It retains the latest round's call IDs, arguments, and results together.

The first retained user message can carry a bounded historical excerpt. It includes a short excerpt from the earliest omitted user request, recent omitted replies and requests, and tool names, statuses, and file paths when present. It leaves the retained user text intact. The notes omit raw tool output and arguments. The app keeps the original local conversation and uses no extra inference request.

The inference gateway contract stays the same. This handles the transport limits, while model-specific token budgets remain separate. Regression fixtures cover historical excerpts and removal of an earlier round in an active turn. Builds, tests, and live inference verification remain pending.
