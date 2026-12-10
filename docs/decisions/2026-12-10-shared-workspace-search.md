# Shared desktop workspace search

The desktop search commands and their ticket callers now use the same Rust search engine as Agent. The host keeps its existing JSON response shape and moves interactive search off the UI thread. The engine applies workspace ignore rules and limits, returns real regex match columns, and reports partial results. An empty path query still lists files, and include filters now use the shared glob syntax.

The `file-search` crate still handles file inventory and the older `grep` and `glob` aliases. Those calls have different contracts and are outside this change. The terminal crate and desktop terminal host are another overlap. Their session, resizing, output, and shutdown behavior needs comparison before either implementation can be removed.

The Git whitespace check covers this change. Tests and the installed desktop build remain pending.
