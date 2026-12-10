# Atomic Agent source edits

Direct file writes and search-and-replace edits use the workspace path fence and an exclusive temporary file in the destination directory. The host flushes the new contents before replacing the destination. Atomic writing also preserves existing file permissions on Unix hosts.

Search-and-replace reads up to 32 MiB of source text and requires one exact match. For a file using CRLF consistently, the host adapts pasted LF line breaks to CRLF. An unchanged replacement skips the filesystem write. The host checks that the target still has the same contents immediately before publishing a patch. Undo uses the same check when restoring existing text. An external process can still write during the interval between checking and renaming the file.

Regression fixtures cover a stale patch input and a multiline CRLF edit. Builds, tests, and installed desktop verification remain pending.
