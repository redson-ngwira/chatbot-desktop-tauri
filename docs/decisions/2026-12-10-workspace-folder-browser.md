# Browse workspace folders in the Files pane

Status: accepted

## Context

The existing recursive Files feed serves file search and references.
It returns files only, so an empty folder created by the Agent is
invisible in that feed.

## Decision

Add a read-only Tauri command for the immediate children of a workspace
folder. Reuse the project file-entry shape and the existing path fence.
Return folders ahead of files and disclose when the listing reaches its
cap. Files uses this listing for breadcrumb navigation and filtering
within the current folder. Successful directory tool rows can open that
folder directly. Opened files use the existing editor tab.

## Alternatives considered

Changing the recursive file feed to return directory entries would change
the inputs to file-only consumers. Building a tree from the file feed
would still omit empty directories.

## Consequences

Browsing skips hidden entries, common build/dependency folders, symlinks,
and names excluded by the path fence. Folder targets are tied to the
workspace that opened them. The recursive file feed retains its contract.

## Evidence

Source implementation. Live UI and platform behavior remain unverified.

Supersedes: none.
