# Open Agent search matches

Expanded Agent text search rows show each available match with its workspace-relative path, line, column, and excerpt. Selecting a match opens the editor pane and focuses that line. Older tool results without coordinates retain their original text display.

The desktop `agent_read_source_match` command resolves the workspace from the conversation. It reads up to 25 surrounding lines on either side through the bounded Agent source reader and returns their original numbering. The editor highlights the excerpt and keeps separate history entries for jumps to different lines in the same file. Ordinary file opens still use the existing whole-file viewer.

The match parser has a regression fixture. The desktop build and rendered behavior have yet to be verified.
