# Desktop pull requests

The Pull Requests tab resolves the selected workspace's GitHub remote and lists up to 50 recent pull requests through the local GitHub CLI. It uses the user's existing CLI connection and reports missing authentication or access. The list shows the title, number, state, and branches, with local filtering and refresh.

Selecting a row opens the PR in the system browser. The host constructs the URL from the GitHub remote and checks that the remote still matches the displayed repository before opening. Compare on GitHub opens the creation flow, using the local remote default branch when available or an explicitly entered base. The user can select both branches in GitHub if the local default is unavailable. The desktop does not create or push branches or submit pull requests through these controls.

The list covers the repository. Agent-created attribution and in-app creation remain separate work. Builds, tests, authenticated listing and system browser opening remain unverified.
