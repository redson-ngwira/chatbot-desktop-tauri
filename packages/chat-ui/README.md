# @workspace/chat-ui

Versioned React chat interface shared by the website and Tauri desktop client. The website repository owns this source package.

The browser host imports `ChatApp` and `@workspace/chat-ui/styles.css`. The native host calls `configureClient` once before mounting, supplying a request transport, a file-save function and an error callback. No Tauri dependency is imported here.

Product modules remain under `src/app`, `src/features` and `src/shared`. Styles and local fonts are included. GraphQL operations/types are generated using the website scripts. Website unit, browser and architecture checks exercise this package.

Run `npm pack --workspace @workspace/chat-ui` from the website root to produce a versioned source package for another React/TypeScript host (including a Next.js client boundary). The desktop repo's `npm run ui:sync` consumes this package as a pinned archive, with no copied source tree. Update the package version for subsequent releases and commit the consuming repo's archive/lockfile update.
