# Desktop Agent delegation

Code and Multitask turns can advertise a delegated investigation tool to the signed-in inference gateway. The gateway accepts completed task calls in later transcript rounds. The desktop runs the child in its own saved, read-only session using the same workspace, model, and Stop flag. The parent receives the report and remains responsible for edits and verification.

Each turn can delegate at most twice, sequentially. A child can use up to four model rounds and cannot write files, run commands, or delegate again. Ask, Plan, Debug, and the child request also tell the inference gateway to advertise read tools only. A completed delegation has a link to its saved conversation.

The gateway and desktop commits are a pair. Older deployed gateways ignore the new request headers and do not offer delegation. A live paired release and a signed-in end-to-end test are pending.
